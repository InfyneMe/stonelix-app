import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Modal, TextInput, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BarChart } from 'react-native-gifted-charts';
import { Filter, LogOut, TrendingUp, Package, ShoppingCart, DollarSign } from 'lucide-react-native';
import { useAuth } from '../_layout';
import { useRouter } from 'expo-router';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface DashboardData {
  total_products_sold: number;
  total_revenue: number;
  total_orders: number;
  unique_products: number;
  product_wise_sales: Array<{ name: string; category: string; quantity: number; revenue: number }>;
  category_wise_sales: Array<{ category: string; quantity: number; revenue: number }>;
  recent_sales: Array<any>;
}

export default function DashboardScreen() {
  const { token, user, logout } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showFilter, setShowFilter] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');

  const fetchDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      let url = `${API_URL}/api/dashboard?`;
      if (filterCategory) url += `category=${encodeURIComponent(filterCategory)}&`;
      if (filterStartDate) url += `start_date=${filterStartDate}&`;
      if (filterEndDate) url += `end_date=${filterEndDate}&`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      setData(json);
    } catch (e) {
      console.error('Dashboard fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, filterCategory, filterStartDate, filterEndDate]);

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${API_URL}/api/categories`);
      const cats = await res.json();
      setCategories(cats);
    } catch (e) { console.error(e); }
  };

  const seedAndLoad = async () => {
    try {
      await fetch(`${API_URL}/api/seed`, { method: 'POST' });
      await fetchDashboard();
      await fetchCategories();
    } catch (e) { console.error(e); }
  };

  useEffect(() => { seedAndLoad(); }, []);
  useEffect(() => { fetchDashboard(); }, [filterCategory, filterStartDate, filterEndDate]);

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  const clearFilters = () => {
    setFilterCategory('');
    setFilterStartDate('');
    setFilterEndDate('');
    setShowFilter(false);
  };

  const barData = data?.product_wise_sales?.slice(0, 8).map((p) => ({
    value: p.revenue,
    label: p.name.length > 6 ? p.name.slice(0, 6) + '..' : p.name,
    frontColor: '#0066FF',
    topLabelComponent: () => (
      <Text style={{ color: '#A1A1AA', fontSize: 9, marginBottom: 2 }}>${Math.round(p.revenue)}</Text>
    ),
  })) || [];

  if (loading && !data) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#0066FF" style={{ flex: 1 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Welcome back,</Text>
          <Text style={styles.userName}>{user?.name || 'User'}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity testID="filter-btn" style={styles.iconBtn} onPress={() => setShowFilter(true)}>
            <Filter color={filterCategory || filterStartDate ? '#0066FF' : '#A1A1AA'} size={20} />
          </TouchableOpacity>
          <TouchableOpacity testID="logout-btn" style={styles.iconBtn} onPress={handleLogout}>
            <LogOut color="#EF4444" size={20} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchDashboard(true)} tintColor="#0066FF" />}
      >
        {/* Summary Cards */}
        <View style={styles.cardsRow}>
          <View style={[styles.summaryCard, { borderLeftColor: '#0066FF' }]}>
            <DollarSign color="#0066FF" size={20} />
            <Text style={styles.cardValue}>${data?.total_revenue?.toLocaleString() || '0'}</Text>
            <Text style={styles.cardLabel}>Total Revenue</Text>
          </View>
          <View style={[styles.summaryCard, { borderLeftColor: '#22C55E' }]}>
            <ShoppingCart color="#22C55E" size={20} />
            <Text style={styles.cardValue}>{data?.total_orders?.toLocaleString() || '0'}</Text>
            <Text style={styles.cardLabel}>Total Orders</Text>
          </View>
        </View>
        <View style={styles.cardsRow}>
          <View style={[styles.summaryCard, { borderLeftColor: '#EAB308' }]}>
            <Package color="#EAB308" size={20} />
            <Text style={styles.cardValue}>{data?.total_products_sold?.toLocaleString() || '0'}</Text>
            <Text style={styles.cardLabel}>Units Sold</Text>
          </View>
          <View style={[styles.summaryCard, { borderLeftColor: '#A855F7' }]}>
            <TrendingUp color="#A855F7" size={20} />
            <Text style={styles.cardValue}>{data?.unique_products || '0'}</Text>
            <Text style={styles.cardLabel}>Products</Text>
          </View>
        </View>

        {/* Bar Chart */}
        {barData.length > 0 && (
          <View style={styles.chartCard}>
            <Text style={styles.sectionTitle}>Revenue by Product</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <BarChart
                data={barData}
                barWidth={28}
                spacing={16}
                roundedTop
                roundedBottom
                xAxisThickness={0}
                yAxisThickness={0}
                yAxisTextStyle={{ color: '#52525B', fontSize: 10 }}
                xAxisLabelTextStyle={{ color: '#A1A1AA', fontSize: 8, width: 50, textAlign: 'center' }}
                noOfSections={4}
                backgroundColor="#1A1A1A"
                rulesColor="#2A2A2A"
                hideRules={false}
                isAnimated
                width={barData.length * 50}
              />
            </ScrollView>
          </View>
        )}

        {/* Category Sales */}
        <View style={styles.chartCard}>
          <Text style={styles.sectionTitle}>Sales by Category</Text>
          {data?.category_wise_sales?.map((cat, i) => {
            const maxRev = data.category_wise_sales[0]?.revenue || 1;
            const pct = (cat.revenue / maxRev) * 100;
            return (
              <View key={i} style={styles.catRow}>
                <View style={styles.catInfo}>
                  <Text style={styles.catName}>{cat.category}</Text>
                  <Text style={styles.catRevenue}>${cat.revenue.toLocaleString()}</Text>
                </View>
                <View style={styles.catBarBg}>
                  <View style={[styles.catBarFill, { width: `${pct}%` }]} />
                </View>
                <Text style={styles.catQty}>{cat.quantity} units</Text>
              </View>
            );
          })}
        </View>

        {/* Recent Sales */}
        <View style={[styles.chartCard, { marginBottom: 24 }]}>
          <Text style={styles.sectionTitle}>Recent Sales</Text>
          {data?.recent_sales?.slice(0, 5).map((sale, i) => (
            <View key={i} style={styles.saleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.saleName}>{sale.product_name}</Text>
                <Text style={styles.saleDate}>{sale.date} · {sale.category}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.salePrice}>${sale.total_price.toFixed(2)}</Text>
                <Text style={styles.saleQty}>x{sale.quantity}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Filter Modal */}
      <Modal visible={showFilter} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Filters</Text>

            <Text style={styles.filterLabel}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <TouchableOpacity
                testID="filter-all-btn"
                style={[styles.chip, !filterCategory && styles.chipActive]}
                onPress={() => setFilterCategory('')}
              >
                <Text style={[styles.chipText, !filterCategory && styles.chipTextActive]}>All</Text>
              </TouchableOpacity>
              {categories.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  testID={`filter-cat-${cat}`}
                  style={[styles.chip, filterCategory === cat && styles.chipActive]}
                  onPress={() => setFilterCategory(cat)}
                >
                  <Text style={[styles.chipText, filterCategory === cat && styles.chipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.filterLabel}>Start Date (YYYY-MM-DD)</Text>
            <TextInput
              testID="filter-start-date"
              style={styles.filterInput}
              placeholder="2026-01-01"
              placeholderTextColor="#52525B"
              value={filterStartDate}
              onChangeText={setFilterStartDate}
            />

            <Text style={styles.filterLabel}>End Date (YYYY-MM-DD)</Text>
            <TextInput
              testID="filter-end-date"
              style={styles.filterInput}
              placeholder="2026-03-01"
              placeholderTextColor="#52525B"
              value={filterEndDate}
              onChangeText={setFilterEndDate}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity testID="clear-filters-btn" style={styles.clearBtn} onPress={clearFilters}>
                <Text style={styles.clearBtnText}>Clear All</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="apply-filters-btn" style={styles.applyBtn} onPress={() => setShowFilter(false)}>
                <Text style={styles.applyBtnText}>Apply</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0D', paddingHorizontal: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16 },
  greeting: { fontSize: 14, color: '#A1A1AA' },
  userName: { fontSize: 24, fontWeight: '700', color: '#FFFFFF' },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#1A1A1A', alignItems: 'center', justifyContent: 'center' },

  cardsRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  summaryCard: {
    flex: 1, backgroundColor: '#1A1A1A', borderRadius: 16, padding: 16,
    borderLeftWidth: 3,
  },
  cardValue: { fontSize: 22, fontWeight: '700', color: '#FFFFFF', marginTop: 8 },
  cardLabel: { fontSize: 12, color: '#A1A1AA', marginTop: 4 },

  chartCard: { backgroundColor: '#1A1A1A', borderRadius: 16, padding: 16, marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF', marginBottom: 16 },

  catRow: { marginBottom: 14 },
  catInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  catName: { fontSize: 14, color: '#FFFFFF', fontWeight: '500' },
  catRevenue: { fontSize: 14, color: '#0066FF', fontWeight: '600' },
  catBarBg: { height: 6, backgroundColor: '#2A2A2A', borderRadius: 3, overflow: 'hidden' },
  catBarFill: { height: 6, backgroundColor: '#0066FF', borderRadius: 3 },
  catQty: { fontSize: 11, color: '#52525B', marginTop: 4 },

  saleRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#1F1F1F' },
  saleName: { fontSize: 14, color: '#FFFFFF', fontWeight: '500' },
  saleDate: { fontSize: 11, color: '#52525B', marginTop: 2 },
  salePrice: { fontSize: 14, color: '#22C55E', fontWeight: '600' },
  saleQty: { fontSize: 11, color: '#52525B', marginTop: 2 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1A1A1A', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: '#FFFFFF', marginBottom: 20 },
  filterLabel: { fontSize: 14, color: '#A1A1AA', fontWeight: '600', marginBottom: 8, marginTop: 8 },
  filterInput: { backgroundColor: '#2A2A2A', borderRadius: 10, padding: 12, color: '#FFFFFF', fontSize: 14, borderWidth: 1, borderColor: '#3A3A3A' },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: '#2A2A2A', marginRight: 8 },
  chipActive: { backgroundColor: '#0066FF' },
  chipText: { color: '#A1A1AA', fontSize: 13, fontWeight: '500' },
  chipTextActive: { color: '#FFFFFF' },
  modalButtons: { flexDirection: 'row', gap: 12, marginTop: 24 },
  clearBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: '#2A2A2A', alignItems: 'center' },
  clearBtnText: { color: '#A1A1AA', fontWeight: '600', fontSize: 14 },
  applyBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: '#0066FF', alignItems: 'center' },
  applyBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
});
