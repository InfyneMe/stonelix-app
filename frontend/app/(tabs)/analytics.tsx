import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Modal, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BarChart, LineChart } from 'react-native-gifted-charts';
import { TrendingUp, Award, Filter, X } from 'lucide-react-native';
import { useAuth } from '../_layout';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface AnalyticsData {
  top_selling_products: Array<{ name: string; category: string; quantity: number; revenue: number }>;
  sales_trends: Array<{ date: string; quantity: number; revenue: number }>;
  category_performance: Array<{ category: string; quantity: number; revenue: number }>;
  daily_sales: Array<{ date: string; quantity: number; revenue: number }>;
}

export default function AnalyticsScreen() {
  const { token } = useAuth();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showFilter, setShowFilter] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');

  const fetchAnalytics = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      let url = `${API_URL}/api/analytics?`;
      if (filterCategory) url += `category=${encodeURIComponent(filterCategory)}&`;
      if (filterStartDate) url += `start_date=${filterStartDate}&`;
      if (filterEndDate) url += `end_date=${filterEndDate}&`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      setData(await res.json());
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  }, [token, filterCategory, filterStartDate, filterEndDate]);

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${API_URL}/api/categories`);
      setCategories(await res.json());
    } catch (e) { console.error(e); }
  };

  useEffect(() => { fetchAnalytics(); fetchCategories(); }, []);
  useEffect(() => { fetchAnalytics(); }, [filterCategory, filterStartDate, filterEndDate]);

  const trendData = data?.sales_trends?.map((t) => ({
    value: t.revenue,
    dataPointText: '',
    label: t.date.slice(5),
  })) || [];

  const topBarData = data?.top_selling_products?.slice(0, 6).map((p, i) => ({
    value: p.revenue,
    label: p.name.length > 6 ? p.name.slice(0, 6) + '..' : p.name,
    frontColor: i === 0 ? '#0066FF' : i === 1 ? '#3B82F6' : i === 2 ? '#60A5FA' : '#93C5FD',
    topLabelComponent: () => (
      <Text style={{ color: '#A1A1AA', fontSize: 9, marginBottom: 2 }}>${Math.round(p.revenue)}</Text>
    ),
  })) || [];

  const dailyBarData = data?.daily_sales?.map((d, i) => ({
    value: d.revenue,
    label: d.date.slice(8),
    frontColor: '#0066FF',
  })) || [];

  const clearFilters = () => {
    setFilterCategory('');
    setFilterStartDate('');
    setFilterEndDate('');
    setShowFilter(false);
  };

  if (loading && !data) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#0066FF" style={{ flex: 1 }} />
      </SafeAreaView>
    );
  }

  const totalRevenue = data?.top_selling_products?.reduce((sum, p) => sum + p.revenue, 0) || 0;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Analytics</Text>
        <TouchableOpacity testID="analytics-filter-btn" style={styles.filterBtn} onPress={() => setShowFilter(true)}>
          <Filter color={filterCategory || filterStartDate ? '#0066FF' : '#A1A1AA'} size={20} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchAnalytics(true)} tintColor="#0066FF" />}
      >
        {/* Top Selling Products */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Award color="#EAB308" size={20} />
            <Text style={styles.sectionTitle}>Top Selling Products</Text>
          </View>
          {data?.top_selling_products?.slice(0, 5).map((product, i) => {
            const pct = totalRevenue > 0 ? (product.revenue / totalRevenue) * 100 : 0;
            return (
              <View key={i} style={styles.topRow}>
                <View style={styles.rankBadge}>
                  <Text style={styles.rankText}>#{i + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.productName}>{product.name}</Text>
                  <View style={styles.progressBg}>
                    <View style={[styles.progressFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.productMeta}>{product.category} · {product.quantity} units</Text>
                </View>
                <Text style={styles.productRevenue}>${product.revenue.toLocaleString()}</Text>
              </View>
            );
          })}
        </View>

        {/* Revenue by Top Products Bar Chart */}
        {topBarData.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Revenue by Top Products</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <BarChart
                data={topBarData}
                barWidth={32}
                spacing={18}
                roundedTop
                roundedBottom
                xAxisThickness={0}
                yAxisThickness={0}
                yAxisTextStyle={{ color: '#52525B', fontSize: 10 }}
                xAxisLabelTextStyle={{ color: '#A1A1AA', fontSize: 8, width: 50, textAlign: 'center' }}
                noOfSections={4}
                backgroundColor="#1A1A1A"
                rulesColor="#2A2A2A"
                isAnimated
                width={topBarData.length * 55}
              />
            </ScrollView>
          </View>
        )}

        {/* Daily Sales Chart */}
        {dailyBarData.length > 0 && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <TrendingUp color="#22C55E" size={20} />
              <Text style={styles.sectionTitle}>Daily Sales (Last 7 Days)</Text>
            </View>
            <BarChart
              data={dailyBarData}
              barWidth={30}
              spacing={14}
              roundedTop
              xAxisThickness={0}
              yAxisThickness={0}
              yAxisTextStyle={{ color: '#52525B', fontSize: 10 }}
              xAxisLabelTextStyle={{ color: '#A1A1AA', fontSize: 10 }}
              noOfSections={4}
              backgroundColor="#1A1A1A"
              rulesColor="#2A2A2A"
              isAnimated
            />
          </View>
        )}

        {/* Category Performance */}
        <View style={[styles.card, { marginBottom: 24 }]}>
          <Text style={styles.sectionTitle}>Category Performance</Text>
          {data?.category_performance?.map((cat, i) => {
            const maxRev = data.category_performance[0]?.revenue || 1;
            const pct = (cat.revenue / maxRev) * 100;
            const catColors = ['#0066FF', '#22C55E', '#EAB308', '#EF4444', '#A855F7'];
            return (
              <View key={i} style={styles.catRow}>
                <View style={[styles.catDot, { backgroundColor: catColors[i % catColors.length] }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.catInfo}>
                    <Text style={styles.catName}>{cat.category}</Text>
                    <Text style={styles.catRevenue}>${cat.revenue.toLocaleString()}</Text>
                  </View>
                  <View style={styles.catBarBg}>
                    <View style={[styles.catBarFill, { width: `${pct}%`, backgroundColor: catColors[i % catColors.length] }]} />
                  </View>
                  <Text style={styles.catQty}>{cat.quantity} units sold</Text>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Filter Modal */}
      <Modal visible={showFilter} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filter Analytics</Text>
              <TouchableOpacity testID="close-analytics-filter" onPress={() => setShowFilter(false)}>
                <X color="#A1A1AA" size={24} />
              </TouchableOpacity>
            </View>

            <Text style={styles.filterLabel}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <TouchableOpacity
                style={[styles.chip, !filterCategory && styles.chipActive]}
                onPress={() => setFilterCategory('')}
              >
                <Text style={[styles.chipText, !filterCategory && styles.chipTextActive]}>All</Text>
              </TouchableOpacity>
              {categories.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[styles.chip, filterCategory === cat && styles.chipActive]}
                  onPress={() => setFilterCategory(cat)}
                >
                  <Text style={[styles.chipText, filterCategory === cat && styles.chipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.filterLabel}>Start Date (YYYY-MM-DD)</Text>
            <TextInput
              testID="analytics-start-date"
              style={styles.filterInput}
              placeholder="2026-01-01"
              placeholderTextColor="#52525B"
              value={filterStartDate}
              onChangeText={setFilterStartDate}
            />

            <Text style={styles.filterLabel}>End Date (YYYY-MM-DD)</Text>
            <TextInput
              testID="analytics-end-date"
              style={styles.filterInput}
              placeholder="2026-03-01"
              placeholderTextColor="#52525B"
              value={filterEndDate}
              onChangeText={setFilterEndDate}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity testID="clear-analytics-filters" style={styles.clearBtn} onPress={clearFilters}>
                <Text style={styles.clearBtnText}>Clear All</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="apply-analytics-filters" style={styles.applyBtn} onPress={() => setShowFilter(false)}>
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
  title: { fontSize: 28, fontWeight: '700', color: '#FFFFFF' },
  filterBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#1A1A1A', alignItems: 'center', justifyContent: 'center' },

  card: { backgroundColor: '#1A1A1A', borderRadius: 16, padding: 16, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },

  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  rankBadge: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#2A2A2A', alignItems: 'center', justifyContent: 'center' },
  rankText: { fontSize: 12, fontWeight: '700', color: '#0066FF' },
  productName: { fontSize: 14, fontWeight: '600', color: '#FFFFFF', marginBottom: 4 },
  progressBg: { height: 4, backgroundColor: '#2A2A2A', borderRadius: 2, overflow: 'hidden', marginBottom: 4 },
  progressFill: { height: 4, backgroundColor: '#0066FF', borderRadius: 2 },
  productMeta: { fontSize: 11, color: '#52525B' },
  productRevenue: { fontSize: 16, fontWeight: '700', color: '#22C55E' },

  catRow: { flexDirection: 'row', gap: 10, marginBottom: 16, alignItems: 'flex-start' },
  catDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  catInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  catName: { fontSize: 14, color: '#FFFFFF', fontWeight: '500' },
  catRevenue: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  catBarBg: { height: 6, backgroundColor: '#2A2A2A', borderRadius: 3, overflow: 'hidden' },
  catBarFill: { height: 6, borderRadius: 3 },
  catQty: { fontSize: 11, color: '#52525B', marginTop: 4 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1A1A1A', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: '#FFFFFF' },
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
