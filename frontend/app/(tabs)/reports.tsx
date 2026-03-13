import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Modal, TextInput, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FileText, Plus, Download, ChevronRight, X, Calendar } from 'lucide-react-native';
import { useAuth } from '../_layout';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Report {
  id: string;
  name: string;
  date_range_start: string;
  date_range_end: string;
  total_quantity: number;
  total_sales: number;
  product_count: number;
  created_at: string;
  items: Array<{ product_name: string; category: string; quantity: number; total_sales: number }>;
}

export default function ReportsScreen() {
  const { token } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showGenerate, setShowGenerate] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [generating, setGenerating] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [genStartDate, setGenStartDate] = useState('2026-01-01');
  const [genEndDate, setGenEndDate] = useState('2026-03-01');
  const [genCategory, setGenCategory] = useState('');
  const [exporting, setExporting] = useState(false);

  const fetchReports = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/reports`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      setReports(json);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  }, [token]);

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${API_URL}/api/categories`);
      setCategories(await res.json());
    } catch (e) { console.error(e); }
  };

  useEffect(() => { fetchReports(); fetchCategories(); }, []);

  const generateReport = async () => {
    setGenerating(true);
    try {
      const body: any = {};
      if (genStartDate) body.start_date = genStartDate;
      if (genEndDate) body.end_date = genEndDate;
      if (genCategory) body.category = genCategory;
      const res = await fetch(`${API_URL}/api/reports/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('Failed to generate report');
      const report = await res.json();
      setShowGenerate(false);
      setSelectedReport(report);
      setShowDetail(true);
      fetchReports();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally { setGenerating(false); }
  };

  const exportPDF = async (reportId: string) => {
    setExporting(true);
    try {
      const res = await fetch(`${API_URL}/api/reports/${reportId}/pdf`);
      if (!res.ok) throw new Error('Failed to download PDF');
      const blob = await res.blob();

      // Convert blob to base64
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onloadend = () => {
          const base64 = reader.result as string;
          resolve(base64.split(',')[1]);
        };
      });
      reader.readAsDataURL(blob);
      const base64Data = await base64Promise;

      // Create HTML to print/share as PDF
      const report = reports.find(r => r.id === reportId) || selectedReport;
      const html = `
        <html><head><style>
          body { font-family: Helvetica; padding: 20px; }
          h1 { color: #0066FF; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th { background: #0066FF; color: white; padding: 10px; text-align: left; }
          td { padding: 8px; border-bottom: 1px solid #eee; }
          .summary { background: #f8f8f8; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
        </style></head><body>
        <h1>${report?.name || 'Sales Report'}</h1>
        <div class="summary">
          <p><strong>Date Range:</strong> ${report?.date_range_start} to ${report?.date_range_end}</p>
          <p><strong>Total Quantity:</strong> ${report?.total_quantity}</p>
          <p><strong>Total Sales:</strong> $${report?.total_sales?.toLocaleString()}</p>
          <p><strong>Products:</strong> ${report?.product_count}</p>
        </div>
        <table>
          <tr><th>Product</th><th>Category</th><th>Qty</th><th>Sales</th></tr>
          ${report?.items?.map(i => `<tr><td>${i.product_name}</td><td>${i.category}</td><td>${i.quantity}</td><td>$${i.total_sales.toLocaleString()}</td></tr>`).join('') || ''}
        </table>
        </body></html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Export Report PDF' });
      } else {
        Alert.alert('Success', 'PDF generated successfully');
      }
    } catch (e: any) {
      Alert.alert('Export Error', e.message);
    } finally { setExporting(false); }
  };

  if (loading && reports.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#0066FF" style={{ flex: 1 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Reports</Text>
        <TouchableOpacity testID="generate-report-btn" style={styles.addBtn} onPress={() => setShowGenerate(true)}>
          <Plus color="#FFFFFF" size={20} />
          <Text style={styles.addBtnText}>Generate</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchReports(true)} tintColor="#0066FF" />}
      >
        {reports.length === 0 ? (
          <View style={styles.emptyState}>
            <FileText color="#52525B" size={48} />
            <Text style={styles.emptyTitle}>No Reports Yet</Text>
            <Text style={styles.emptySubtitle}>Generate your first sales report</Text>
          </View>
        ) : (
          reports.map((report) => (
            <TouchableOpacity
              key={report.id}
              testID={`report-item-${report.id}`}
              style={styles.reportCard}
              onPress={() => { setSelectedReport(report); setShowDetail(true); }}
            >
              <View style={styles.reportIcon}>
                <FileText color="#0066FF" size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.reportName} numberOfLines={1}>{report.name}</Text>
                <Text style={styles.reportMeta}>
                  {report.product_count} products · {report.total_quantity} units
                </Text>
                <Text style={styles.reportDate}>{report.created_at.slice(0, 10)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.reportTotal}>${report.total_sales.toLocaleString()}</Text>
                <ChevronRight color="#52525B" size={16} style={{ marginTop: 4 }} />
              </View>
            </TouchableOpacity>
          ))
        )}
        <View style={{ height: 24 }} />
      </ScrollView>

      {/* Generate Report Modal */}
      <Modal visible={showGenerate} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Generate Report</Text>
              <TouchableOpacity testID="close-generate-modal" onPress={() => setShowGenerate(false)}>
                <X color="#A1A1AA" size={24} />
              </TouchableOpacity>
            </View>

            <Text style={styles.filterLabel}>Start Date</Text>
            <TextInput
              testID="gen-start-date"
              style={styles.filterInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#52525B"
              value={genStartDate}
              onChangeText={setGenStartDate}
            />

            <Text style={styles.filterLabel}>End Date</Text>
            <TextInput
              testID="gen-end-date"
              style={styles.filterInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#52525B"
              value={genEndDate}
              onChangeText={setGenEndDate}
            />

            <Text style={styles.filterLabel}>Category (optional)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <TouchableOpacity
                style={[styles.chip, !genCategory && styles.chipActive]}
                onPress={() => setGenCategory('')}
              >
                <Text style={[styles.chipText, !genCategory && styles.chipTextActive]}>All</Text>
              </TouchableOpacity>
              {categories.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[styles.chip, genCategory === cat && styles.chipActive]}
                  onPress={() => setGenCategory(cat)}
                >
                  <Text style={[styles.chipText, genCategory === cat && styles.chipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity
              testID="confirm-generate-btn"
              style={[styles.generateBtn, generating && { opacity: 0.7 }]}
              onPress={generateReport}
              disabled={generating}
            >
              {generating ? <ActivityIndicator color="#fff" /> : <Text style={styles.generateBtnText}>Generate Report</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Report Detail Modal */}
      <Modal visible={showDetail} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>{selectedReport?.name}</Text>
              <TouchableOpacity testID="close-detail-modal" onPress={() => setShowDetail(false)}>
                <X color="#A1A1AA" size={24} />
              </TouchableOpacity>
            </View>

            <View style={styles.detailSummary}>
              <View style={styles.detailItem}>
                <Text style={styles.detailLabel}>Total Sales</Text>
                <Text style={styles.detailValue}>${selectedReport?.total_sales.toLocaleString()}</Text>
              </View>
              <View style={styles.detailItem}>
                <Text style={styles.detailLabel}>Total Quantity</Text>
                <Text style={styles.detailValue}>{selectedReport?.total_quantity}</Text>
              </View>
              <View style={styles.detailItem}>
                <Text style={styles.detailLabel}>Products</Text>
                <Text style={styles.detailValue}>{selectedReport?.product_count}</Text>
              </View>
            </View>

            <ScrollView style={{ maxHeight: 300 }}>
              {selectedReport?.items?.map((item, i) => (
                <View key={i} style={styles.detailRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailProduct}>{item.product_name}</Text>
                    <Text style={styles.detailCat}>{item.category}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.detailSales}>${item.total_sales.toLocaleString()}</Text>
                    <Text style={styles.detailQty}>{item.quantity} units</Text>
                  </View>
                </View>
              ))}
            </ScrollView>

            <TouchableOpacity
              testID="export-pdf-btn"
              style={[styles.exportBtn, exporting && { opacity: 0.7 }]}
              onPress={() => selectedReport && exportPDF(selectedReport.id)}
              disabled={exporting}
            >
              {exporting ? <ActivityIndicator color="#fff" /> : (
                <>
                  <Download color="#FFFFFF" size={18} />
                  <Text style={styles.exportBtnText}>Export PDF</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0D', paddingHorizontal: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16 },
  title: { fontSize: 28, fontWeight: '700', color: '#FFFFFF' },
  addBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0066FF', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, gap: 6 },
  addBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },

  emptyState: { alignItems: 'center', paddingTop: 80 },
  emptyTitle: { fontSize: 18, fontWeight: '600', color: '#A1A1AA', marginTop: 16 },
  emptySubtitle: { fontSize: 14, color: '#52525B', marginTop: 4 },

  reportCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#1A1A1A',
    borderRadius: 16, padding: 16, marginBottom: 10, gap: 12,
  },
  reportIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(0,102,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  reportName: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  reportMeta: { fontSize: 12, color: '#A1A1AA', marginTop: 2 },
  reportDate: { fontSize: 11, color: '#52525B', marginTop: 2 },
  reportTotal: { fontSize: 16, fontWeight: '700', color: '#22C55E' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1A1A1A', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: '#FFFFFF', flex: 1, marginRight: 12 },

  filterLabel: { fontSize: 14, color: '#A1A1AA', fontWeight: '600', marginBottom: 8, marginTop: 12 },
  filterInput: { backgroundColor: '#2A2A2A', borderRadius: 10, padding: 12, color: '#FFFFFF', fontSize: 14, borderWidth: 1, borderColor: '#3A3A3A' },

  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: '#2A2A2A', marginRight: 8 },
  chipActive: { backgroundColor: '#0066FF' },
  chipText: { color: '#A1A1AA', fontSize: 13, fontWeight: '500' },
  chipTextActive: { color: '#FFFFFF' },

  generateBtn: { backgroundColor: '#0066FF', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 24 },
  generateBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },

  detailSummary: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  detailItem: { flex: 1, backgroundColor: '#2A2A2A', borderRadius: 12, padding: 12, alignItems: 'center' },
  detailLabel: { fontSize: 11, color: '#52525B', marginBottom: 4 },
  detailValue: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },

  detailRow: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#2A2A2A' },
  detailProduct: { fontSize: 14, color: '#FFFFFF', fontWeight: '500' },
  detailCat: { fontSize: 11, color: '#52525B', marginTop: 2 },
  detailSales: { fontSize: 14, color: '#22C55E', fontWeight: '600' },
  detailQty: { fontSize: 11, color: '#52525B', marginTop: 2 },

  exportBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0066FF', borderRadius: 12, padding: 16, marginTop: 16, gap: 8 },
  exportBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
