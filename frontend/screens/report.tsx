// screens/report.tsx
// report 테이블 조회 전용 화면 (READ ONLY)
// - GET /reports?limit= 으로 신고 내역 목록만 표시
// - 당겨서 새로고침 & 상단 새로고침 버튼 제공

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const API_URL = 'http://localhost:5000';
const ACCENT = '#2ecc71';

type ReportItem = {
  id: number;
  title?: string;       // 서버에서 reason을 title/content로 매핑할 수 있음
  content?: string;     // 없으면 title 사용
  reporter: string;     // 신고자 userid
  target: string;       // 피신고자 userid
  created_at?: string;  // 'YYYY-MM-DD ...' or ISO
};

export default function ReportScreen() {
  const insets = useSafeAreaInsets();

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [limit] = useState(300); // 필요시 조절

  const formatDate = (s?: string) => {
    if (!s) return '-';
    const d = new Date(s);
    return isNaN(d.getTime()) ? (s.length >= 16 ? s.slice(0, 16) : s) : d.toLocaleString();
  };

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true);

      const token =
        (await AsyncStorage.getItem('token')) ||
        (await AsyncStorage.getItem('@token')) ||
        '';

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${API_URL}/reports?limit=${limit}`, { headers });
      const data = await res.json();
      if (!res.ok || !data?.success || !Array.isArray(data.reports)) {
        throw new Error(data?.message || '불러오기 실패');
      }
      setReports(data.reports);
    } catch (e) {
      console.error('[ReportScreen] fetch error:', e);
      Alert.alert('오류', '신고 내역을 불러오는 중 문제가 발생했습니다.');
      setReports([]);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    fetchReports().catch(() => { });
  }, [fetchReports]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchReports();
    } finally {
      setRefreshing(false);
    }
  }, [fetchReports]);

  const renderItem = ({ item }: { item: ReportItem }) => {
    const text = item.title || item.content || '';
    const firstLine = text.split('\n')[0];
    const secondLine = text.split('\n').slice(1).join(' ').trim();

    return (
      <View style={s.card}>
        <View style={s.row}>
          <Text style={s.who}>
            {item.reporter} <Text style={s.arrow}>→</Text> {item.target}
          </Text>
          <Text style={s.date}>{formatDate(item.created_at)}</Text>
        </View>
        <Text style={s.title} numberOfLines={1}>
          {firstLine || '(제목 없음)'}
        </Text>
        {!!secondLine && (
          <Text style={s.content} numberOfLines={2}>
            {secondLine}
          </Text>
        )}
      </View>
    );
  };

  return (
    <View style={[s.container, { paddingBottom: Math.max(12, insets.bottom) }]}>
      {/* 상단 바 */}
      <View style={s.topBar}>
        <Text style={s.screenTitle}>신고 내역</Text>
        <TouchableOpacity onPress={fetchReports} style={s.refreshBtn} activeOpacity={0.9}>
          <Text style={s.refreshText}>⟳ 새로고침</Text>
        </TouchableOpacity>
      </View>

      {/* 목록 */}
      {loading ? (
        <View style={s.loading}>
          <ActivityIndicator size="large" color={ACCENT} />
          <Text style={{ color: '#555', marginTop: 8 }}>불러오는 중…</Text>
        </View>
      ) : reports.length === 0 ? (
        <View style={s.empty}>
          <Text style={{ color: '#555' }}>신고 내역이 없습니다.</Text>
        </View>
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(it) => String(it.id)}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 12 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5', paddingHorizontal: 14, paddingTop: 12 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  screenTitle: { fontSize: 18, fontWeight: '800', color: '#111' },
  refreshBtn: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#eee', borderRadius: 999 },
  refreshText: { fontWeight: '700', color: '#333' },

  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  who: { fontWeight: '800', color: '#111' },
  arrow: { color: '#999', fontWeight: '900' },
  date: { color: '#666', fontSize: 12 },
  title: { marginTop: 6, fontWeight: '700', color: '#222' },
  content: { marginTop: 4, color: '#333' },
});
