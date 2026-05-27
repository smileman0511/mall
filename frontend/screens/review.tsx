// screens/review.tsx
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useRoute } from '@react-navigation/native';
import axios from 'axios';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SERVER = 'http://localhost:5000';
const ACCENT = '#2ede6e';

type RouteParams = {
  userId?: string;
  targetNick?: string;
};

type TargetUser = {
  userid: string;
  nickname: string;
  image?: string | null;
};

type ReviewItem = {
  id: number;
  comment: string;
  rating?: number;
  created_at: string;
  reviewer_name: string;
  reviewer_profile?: string | null;
};

// ---- helper: 이미지 경로 보정 + 캐시 무효화 ----
const withServer = (u?: string | null): string | null => {
  if (!u) return null;
  const s = String(u).trim();
  if (!s) return null;
  // 이미 절대 URL이면 그대로
  if (/^https?:\/\//i.test(s)) return s;
  // 상대경로면 서버 붙이기
  return `${SERVER}${s.startsWith('/') ? s : `/${s}`}`;
};

const bust = (url: string | null): string | null => {
  if (!url) return null;
  return `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`;
};

export default function ReviewScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();

  const key: string = useMemo(
    () => String(route?.params?.userId ?? route?.params?.targetNick ?? '').trim(),
    [route?.params]
  );

  const [target, setTarget] = useState<TargetUser | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // 신고 모달 상태
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTitle, setReportTitle] = useState('');
  const [reportContent, setReportContent] = useState('');
  const [reporting, setReporting] = useState(false);
  const [selectedReview, setSelectedReview] = useState<ReviewItem | null>(null);

  const titleText = useMemo(() => {
    if (target?.nickname && target?.userid) return `${target.nickname} (@${target.userid})`;
    if (key) return key;
    return '후기';
  }, [target, key]);

  useEffect(() => {
    nav.setOptions?.({ title: '후기' });
  }, [nav]);

  const load = useCallback(async () => {
    if (!key) {
      Alert.alert('오류', '대상 사용자를 확인할 수 없습니다.');
      return;
    }
    try {
      setLoading(true);

      // 대상 사용자 resolve
      const resolved = await axios.get(`${SERVER}/reviews/resolve-user`, {
        params: { nickname: key },
      });
      if (!resolved?.data?.success || !resolved?.data?.user?.userid) {
        throw new Error('resolve failed');
      }
      const user: TargetUser = resolved.data.user;
      setTarget(user);

      // 후기 목록 (최신순)
      const r = await axios.get(`${SERVER}/reviews/${encodeURIComponent(user.userid)}`);
      const list: ReviewItem[] = r?.data?.reviews ?? [];
      setReviews(list);
    } catch (e: any) {
      console.log('[ReviewScreen] load error:', e?.response?.data || e?.message);
      Alert.alert('오류', '후기를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const renderStars = (n: number = 0) => {
    const clamped = Math.max(0, Math.min(5, Math.floor(n)));
    return (
      <Text style={s.stars}>
        {'★'.repeat(clamped)}
        <Text style={{ color: '#bbb' }}>{'☆'.repeat(5 - clamped)}</Text>
      </Text>
    );
  };

  // 후기에서 열 때 item을 넘길 수도, 상단(판매자)에서 열 때는 null로 호출
  const openReport = (item?: ReviewItem | null) => {
    setSelectedReview(item ?? null);
    setReportTitle('');
    setReportContent('');
    setReportOpen(true);
  };

  // ✅ 내 userid 읽기 (프로젝트에서 쓰는 키들 대비)
  const getMyUserId = async (): Promise<string> => {
    const keys = ['@userid', 'userid', '@userId', 'userId', '@meId', 'meId'];
    for (const k of keys) {
      const v = await AsyncStorage.getItem(k);
      if (v && v.trim()) return v.trim();
    }
    return '';
  };

  // ✅ 신고 제출
  const submitReport = async () => {
    if (!reportContent.trim() && !reportTitle.trim()) {
      Alert.alert('입력 확인', '신고 내용을 입력해주세요.');
      return;
    }
    if (!target) {
      setReportOpen(false);
      return;
    }
    try {
      setReporting(true);

      const me = await getMyUserId();
      if (!me) {
        Alert.alert('오류', '내 사용자 ID를 찾을 수 없습니다. 로그인 상태를 확인해주세요.');
        return;
      }

      const token =
        (await AsyncStorage.getItem('token')) ||
        (await AsyncStorage.getItem('@token')) ||
        '';

      const reason = reportTitle.trim()
        ? `${reportTitle.trim()}\n\n${reportContent.trim()}`
        : reportContent.trim();

      await axios.post(
        `${SERVER}/reports`,
        {
          reporterId: me,
          targetUserId: target.userid,
          reason,
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }
      );

      Alert.alert('접수 완료', '신고가 접수되었습니다.');
      setReportOpen(false);
    } catch (e: any) {
      console.log('[ReviewScreen] report submit error:', e?.response?.data || e?.message);
      Alert.alert('오류', '신고 제출 중 문제가 발생했습니다.');
    } finally {
      setReporting(false);
    }
  };

  const renderItem = ({ item }: { item: ReviewItem }) => {
    const reviewerUri = bust(withServer(item.reviewer_profile));
    const avatar = reviewerUri ? { uri: reviewerUri } : null;

    return (
      <View style={s.row}>
        <View style={s.avatarWrap}>
          {avatar ? <Image source={avatar} style={s.avatar} /> : <View style={s.avatarPH} />}
        </View>
        <View style={s.col}>
          <View style={s.headerLine}>
            <Text style={s.reviewerName}>{item.reviewer_name || '알 수 없음'}</Text>
            <View style={s.headRight}>
              <Text style={s.dateText}>
                {new Date(item.created_at).toLocaleDateString()}
              </Text>
            </View>
          </View>
          <View style={s.starLine}>
            {renderStars(item.rating ?? 0)}
            <Text style={s.rateNum}>{(item.rating ?? 0)}/5</Text>
          </View>
          <Text style={s.comment}>{item.comment}</Text>
        </View>
      </View>
    );
  };

  const targetUri = bust(withServer(target?.image));

  return (
    <View style={[s.container, { paddingBottom: insets.bottom }]}>
      {/* 대상 사용자 상단 정보 */}
      <View style={s.targetCard}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
          {targetUri ? (
            <Image source={{ uri: targetUri }} style={s.targetAvatar} />
          ) : (
            <View style={s.targetAvatarPH} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={s.targetName}>{titleText}</Text>
            <Text style={s.targetSub}>상대방에 대한 후기 목록</Text>
          </View>
        </View>

        {/* ✅ 판매자 닉네임 옆 신고 버튼 */}
        <TouchableOpacity
          style={s.reportSellerBtn}
          onPress={() => openReport(null)}
          activeOpacity={0.9}
        >
          <Text style={s.reportSellerBtnText}>신고</Text>
        </TouchableOpacity>
      </View>

      {/* 후기 리스트 */}
      {loading ? (
        <View style={s.loading}>
          <ActivityIndicator size="large" color={ACCENT} />
          <Text style={{ color: '#555', marginTop: 8 }}>불러오는 중…</Text>
        </View>
      ) : reviews.length === 0 ? (
        <View style={s.empty}>
          <Text style={{ color: '#555' }}>등록된 후기가 없습니다.</Text>
        </View>
      ) : (
        <FlatList
          data={reviews}
          keyExtractor={(it) => String(it.id)}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={{ paddingBottom: 16 }}
        />
      )}

      {/* 신고 모달 */}
      <Modal
        visible={reportOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setReportOpen(false)}
      >
        <View style={s.modalWrap}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>신고하기</Text>
            <Text style={s.modalSub}>
              대상: {target?.nickname ?? '-'} (@{target?.userid ?? '-'})
              {selectedReview
                ? `\n리뷰 작성자: ${selectedReview.reviewer_name}`
                : `\n(특정 리뷰 선택 없음 — 판매자 일반 신고)`}
            </Text>

            <TextInput
              style={s.modalInput}
              placeholder="제목 (선택)"
              value={reportTitle}
              onChangeText={setReportTitle}
            />
            <TextInput
              style={[s.modalInput, { height: 100 }]}
              placeholder="신고 내용을 자세히 입력해주세요"
              value={reportContent}
              onChangeText={setReportContent}
              multiline
              textAlignVertical="top"
            />

            <View style={s.modalBtns}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#ddd' }]}
                onPress={() => setReportOpen(false)}
              >
                <Text>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: ACCENT }]}
                onPress={submitReport}
                disabled={reporting}
                activeOpacity={0.9}
              >
                <Text style={{ fontWeight: '800' }}>{reporting ? '제출 중…' : '제출'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },

  targetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    justifyContent: 'space-between',
  },
  targetAvatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#ddd' },
  targetAvatarPH: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#e0e0e0' },
  targetName: { fontSize: 16, fontWeight: '700', color: '#111' },
  targetSub: { fontSize: 12, color: '#777', marginTop: 2 },

  // 상단(판매자) 신고 버튼 스타일
  reportSellerBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#f2f2f2',
  },
  reportSellerBtnText: { fontSize: 13, fontWeight: '800', color: '#333' },

  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  row: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
  },
  avatarWrap: { paddingTop: 2 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ddd' },
  avatarPH: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#e8e8e8' },

  col: { flex: 1 },
  headerLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reviewerName: { fontWeight: '700', color: '#111' },
  dateText: { color: '#888', fontSize: 12 },

  starLine: { flexDirection: 'row', alignItems: 'center', marginTop: 2, marginBottom: 4, gap: 6 },
  stars: { fontSize: 14, color: '#f2b01e' },
  rateNum: { color: '#666', fontSize: 12 },

  comment: { color: '#222', lineHeight: 20 },

  // 모달
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', backgroundColor: '#fff', borderRadius: 12, padding: 16, gap: 10 },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 2 },
  modalSub: { fontSize: 12, color: '#666', marginBottom: 6, lineHeight: 18 },
  modalInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: '#000' },
  modalBtns: { flexDirection: 'row', gap: 8, marginTop: 6 },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
});
