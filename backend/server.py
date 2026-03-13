from fastapi import FastAPI, APIRouter, Depends, HTTPException, status, Response
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
import jwt
from io import BytesIO
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.units import inch

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ.get('JWT_SECRET', 'sales-tracker-secret-key-2026')
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = 72

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ---------- Models ----------
class UserRegister(BaseModel):
    name: str
    email: str
    password: str

class UserLogin(BaseModel):
    email: str
    password: str

class UserResponse(BaseModel):
    id: str
    name: str
    email: str

class TokenResponse(BaseModel):
    token: str
    user: UserResponse

class ProductResponse(BaseModel):
    id: str
    name: str
    category: str
    price: float

class SaleResponse(BaseModel):
    id: str
    product_id: str
    product_name: str
    category: str
    quantity: int
    unit_price: float
    total_price: float
    date: str

class DashboardResponse(BaseModel):
    total_products_sold: int
    total_revenue: float
    total_orders: int
    unique_products: int
    product_wise_sales: list
    category_wise_sales: list
    recent_sales: list

class ReportResponse(BaseModel):
    id: str
    name: str
    date_range_start: str
    date_range_end: str
    total_quantity: int
    total_sales: float
    product_count: int
    created_at: str
    items: list

class AnalyticsResponse(BaseModel):
    top_selling_products: list
    sales_trends: list
    category_performance: list
    daily_sales: list

class FilterParams(BaseModel):
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    product_id: Optional[str] = None
    category: Optional[str] = None

# ---------- Auth Helpers ----------
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

def create_token(user_id: str) -> str:
    payload = {
        "user_id": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRY_HOURS)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

async def get_current_user(token: str = None):
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        token = token.replace("Bearer ", "")
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user = await db.users.find_one({"id": payload["user_id"]}, {"_id": 0})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

# ---------- Auth Routes ----------
@api_router.post("/auth/register", response_model=TokenResponse)
async def register(data: UserRegister):
    existing = await db.users.find_one({"email": data.email}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = str(uuid.uuid4())
    user_doc = {
        "id": user_id,
        "name": data.name,
        "email": data.email,
        "password_hash": hash_password(data.password),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.users.insert_one(user_doc)
    token = create_token(user_id)
    return TokenResponse(
        token=token,
        user=UserResponse(id=user_id, name=data.name, email=data.email)
    )

@api_router.post("/auth/login", response_model=TokenResponse)
async def login(data: UserLogin):
    user = await db.users.find_one({"email": data.email}, {"_id": 0})
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_token(user["id"])
    return TokenResponse(
        token=token,
        user=UserResponse(id=user["id"], name=user["name"], email=user["email"])
    )

@api_router.get("/auth/me", response_model=UserResponse)
async def get_me(authorization: str = ""):
    user = await get_current_user(authorization)
    return UserResponse(id=user["id"], name=user["name"], email=user["email"])

# ---------- Products ----------
@api_router.get("/products", response_model=List[ProductResponse])
async def get_products():
    products = await db.products.find({}, {"_id": 0}).to_list(1000)
    return products

# ---------- Dashboard ----------
@api_router.get("/dashboard")
async def get_dashboard(start_date: Optional[str] = None, end_date: Optional[str] = None,
                        product_id: Optional[str] = None, category: Optional[str] = None):
    match_filter = {}
    if start_date:
        match_filter["date"] = {"$gte": start_date}
    if end_date:
        match_filter.setdefault("date", {})
        match_filter["date"]["$lte"] = end_date
    if product_id:
        match_filter["product_id"] = product_id
    if category:
        match_filter["category"] = category

    sales = await db.sales.find(match_filter, {"_id": 0}).to_list(10000)

    total_quantity = sum(s["quantity"] for s in sales)
    total_revenue = sum(s["total_price"] for s in sales)
    product_names = set(s["product_name"] for s in sales)

    # Product-wise aggregation
    product_map = {}
    for s in sales:
        key = s["product_name"]
        if key not in product_map:
            product_map[key] = {"name": key, "category": s["category"], "quantity": 0, "revenue": 0}
        product_map[key]["quantity"] += s["quantity"]
        product_map[key]["revenue"] += s["total_price"]

    # Category-wise aggregation
    cat_map = {}
    for s in sales:
        key = s["category"]
        if key not in cat_map:
            cat_map[key] = {"category": key, "quantity": 0, "revenue": 0}
        cat_map[key]["quantity"] += s["quantity"]
        cat_map[key]["revenue"] += s["total_price"]

    recent = sorted(sales, key=lambda x: x["date"], reverse=True)[:10]

    return {
        "total_products_sold": total_quantity,
        "total_revenue": round(total_revenue, 2),
        "total_orders": len(sales),
        "unique_products": len(product_names),
        "product_wise_sales": sorted(product_map.values(), key=lambda x: x["revenue"], reverse=True),
        "category_wise_sales": sorted(cat_map.values(), key=lambda x: x["revenue"], reverse=True),
        "recent_sales": recent
    }

# ---------- Reports ----------
@api_router.get("/reports")
async def get_reports():
    reports = await db.reports.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return reports

@api_router.post("/reports/generate")
async def generate_report(filters: FilterParams):
    match_filter = {}
    if filters.start_date:
        match_filter["date"] = {"$gte": filters.start_date}
    if filters.end_date:
        match_filter.setdefault("date", {})
        match_filter["date"]["$lte"] = filters.end_date
    if filters.product_id:
        match_filter["product_id"] = filters.product_id
    if filters.category:
        match_filter["category"] = filters.category

    sales = await db.sales.find(match_filter, {"_id": 0}).to_list(10000)

    # Aggregate by product
    product_map = {}
    for s in sales:
        key = s["product_name"]
        if key not in product_map:
            product_map[key] = {"product_name": key, "category": s["category"], "quantity": 0, "total_sales": 0}
        product_map[key]["quantity"] += s["quantity"]
        product_map[key]["total_sales"] += s["total_price"]

    items = sorted(product_map.values(), key=lambda x: x["total_sales"], reverse=True)
    for item in items:
        item["total_sales"] = round(item["total_sales"], 2)

    start = filters.start_date or "All time"
    end = filters.end_date or "Present"

    report_id = str(uuid.uuid4())
    report = {
        "id": report_id,
        "name": f"Sales Report ({start} to {end})",
        "date_range_start": start,
        "date_range_end": end,
        "total_quantity": sum(i["quantity"] for i in items),
        "total_sales": round(sum(i["total_sales"] for i in items), 2),
        "product_count": len(items),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "items": items
    }
    await db.reports.insert_one(report)
    report.pop("_id", None)
    return report

@api_router.get("/reports/{report_id}/pdf")
async def export_report_pdf(report_id: str):
    report = await db.reports.find_one({"id": report_id}, {"_id": 0})
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")

    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, topMargin=0.5*inch, bottomMargin=0.5*inch)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle('Title2', parent=styles['Title'], fontSize=18, spaceAfter=12)
    subtitle_style = ParagraphStyle('Sub', parent=styles['Normal'], fontSize=11, textColor=colors.grey, spaceAfter=6)

    elements = []
    elements.append(Paragraph(report["name"], title_style))
    elements.append(Paragraph(f"Date Range: {report['date_range_start']} to {report['date_range_end']}", subtitle_style))
    elements.append(Paragraph(f"Generated: {report['created_at'][:10]}", subtitle_style))
    elements.append(Spacer(1, 12))
    elements.append(Paragraph(f"Total Quantity Sold: {report['total_quantity']}", styles['Normal']))
    elements.append(Paragraph(f"Total Sales: ${report['total_sales']:,.2f}", styles['Normal']))
    elements.append(Paragraph(f"Products: {report['product_count']}", styles['Normal']))
    elements.append(Spacer(1, 18))

    table_data = [["Product", "Category", "Qty Sold", "Total Sales"]]
    for item in report["items"]:
        table_data.append([item["product_name"], item["category"], str(item["quantity"]), f"${item['total_sales']:,.2f}"])

    table = Table(table_data, colWidths=[2.5*inch, 1.5*inch, 1*inch, 1.5*inch])
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0066FF')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, 0), 10),
        ('BOTTOMPADDING', (0, 0), (-1, 0), 8),
        ('BACKGROUND', (0, 1), (-1, -1), colors.HexColor('#F8F8F8')),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
        ('ALIGN', (2, 0), (3, -1), 'RIGHT'),
        ('FONTSIZE', (0, 1), (-1, -1), 9),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F0F0F0')]),
    ]))
    elements.append(table)
    doc.build(elements)
    buffer.seek(0)

    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=report_{report_id}.pdf"}
    )

# ---------- Analytics ----------
@api_router.get("/analytics")
async def get_analytics(start_date: Optional[str] = None, end_date: Optional[str] = None,
                        category: Optional[str] = None):
    match_filter = {}
    if start_date:
        match_filter["date"] = {"$gte": start_date}
    if end_date:
        match_filter.setdefault("date", {})
        match_filter["date"]["$lte"] = end_date
    if category:
        match_filter["category"] = category

    sales = await db.sales.find(match_filter, {"_id": 0}).to_list(10000)

    # Top selling products
    product_map = {}
    for s in sales:
        key = s["product_name"]
        if key not in product_map:
            product_map[key] = {"name": key, "category": s["category"], "quantity": 0, "revenue": 0}
        product_map[key]["quantity"] += s["quantity"]
        product_map[key]["revenue"] += s["total_price"]

    top_products = sorted(product_map.values(), key=lambda x: x["revenue"], reverse=True)[:10]
    for p in top_products:
        p["revenue"] = round(p["revenue"], 2)

    # Sales trends (daily)
    day_map = {}
    for s in sales:
        day = s["date"][:10]
        if day not in day_map:
            day_map[day] = {"date": day, "quantity": 0, "revenue": 0}
        day_map[day]["quantity"] += s["quantity"]
        day_map[day]["revenue"] += s["total_price"]

    trends = sorted(day_map.values(), key=lambda x: x["date"])
    for t in trends:
        t["revenue"] = round(t["revenue"], 2)

    # Category performance
    cat_map = {}
    for s in sales:
        key = s["category"]
        if key not in cat_map:
            cat_map[key] = {"category": key, "quantity": 0, "revenue": 0}
        cat_map[key]["quantity"] += s["quantity"]
        cat_map[key]["revenue"] += s["total_price"]

    cat_perf = sorted(cat_map.values(), key=lambda x: x["revenue"], reverse=True)
    for c in cat_perf:
        c["revenue"] = round(c["revenue"], 2)

    # Daily sales (last 7 days from data)
    daily = trends[-7:] if len(trends) >= 7 else trends

    return {
        "top_selling_products": top_products,
        "sales_trends": trends,
        "category_performance": cat_perf,
        "daily_sales": daily
    }

# ---------- Categories ----------
@api_router.get("/categories")
async def get_categories():
    products = await db.products.find({}, {"_id": 0, "category": 1}).to_list(1000)
    categories = list(set(p["category"] for p in products))
    return sorted(categories)

# ---------- Seed Data ----------
@api_router.post("/seed")
async def seed_data():
    # Check if data exists
    count = await db.products.count_documents({})
    if count > 0:
        return {"message": "Data already seeded", "products": count}

    products = [
        {"id": str(uuid.uuid4()), "name": "Wireless Earbuds", "category": "Electronics", "price": 49.99},
        {"id": str(uuid.uuid4()), "name": "Phone Case", "category": "Accessories", "price": 19.99},
        {"id": str(uuid.uuid4()), "name": "USB-C Cable", "category": "Electronics", "price": 12.99},
        {"id": str(uuid.uuid4()), "name": "Laptop Stand", "category": "Office", "price": 39.99},
        {"id": str(uuid.uuid4()), "name": "Mouse Pad", "category": "Office", "price": 14.99},
        {"id": str(uuid.uuid4()), "name": "Screen Protector", "category": "Accessories", "price": 9.99},
        {"id": str(uuid.uuid4()), "name": "Bluetooth Speaker", "category": "Electronics", "price": 79.99},
        {"id": str(uuid.uuid4()), "name": "Desk Lamp", "category": "Office", "price": 34.99},
        {"id": str(uuid.uuid4()), "name": "Webcam HD", "category": "Electronics", "price": 59.99},
        {"id": str(uuid.uuid4()), "name": "Notebook Set", "category": "Stationery", "price": 8.99},
        {"id": str(uuid.uuid4()), "name": "Pen Pack", "category": "Stationery", "price": 5.99},
        {"id": str(uuid.uuid4()), "name": "Backpack", "category": "Accessories", "price": 44.99},
    ]
    await db.products.insert_many(products)

    import random
    sales = []
    base_date = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for day_offset in range(60):
        date = base_date + timedelta(days=day_offset)
        date_str = date.strftime("%Y-%m-%d")
        num_sales = random.randint(3, 8)
        for _ in range(num_sales):
            prod = random.choice(products)
            qty = random.randint(1, 15)
            sale = {
                "id": str(uuid.uuid4()),
                "product_id": prod["id"],
                "product_name": prod["name"],
                "category": prod["category"],
                "quantity": qty,
                "unit_price": prod["price"],
                "total_price": round(prod["price"] * qty, 2),
                "date": date_str,
            }
            sales.append(sale)

    await db.sales.insert_many(sales)

    return {"message": "Data seeded successfully", "products": len(products), "sales": len(sales)}

# ---------- Health ----------
@api_router.get("/health")
async def health():
    return {"status": "ok"}

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
