// screens/write_review.tsx  ← [전체 코드: 기존 제출 로직 유지, "추가만" 표시]
// ======================================================================
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import axios from 'axios';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const SERVER = 'http://localhost:5000';
const ACCENT = '#2ede6e';

// [추가] 프로필과 같은 방식으로 서버 IP를 통일(서버Url 저장 시 우선)
(() => {
  if (!(global as any)._axiosBasePatched) {
    (global as any)._axiosBasePatched = true;
    const KNOWN_BASES = ['http://localhost:5000', 'http://localhost:5000'];
    axios.interceptors.request.use(async (config) => {
      try {
        const pref = (await AsyncStorage.getItem('serverUrl')) || SERVER;
        if (typeof config.url === 'string') {
          for (const b of KNOWN_BASES) {
            if (config.url.startsWith(b)) {
              config.url = config.url.replace(b, pref);
              break;
            }
          }
        }
      } catch {/* ignore */ }
      return config;
    });
  }
})();

type RootStackParamList = {
  WriteReview: { targetId?: string; targetNick?: string };
};
type R = RouteProp<RootStackParamList, 'WriteReview'>;

export default function WriteReviewScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<R>();
  const { targetId, targetNick } = route.params ?? {};

  const [meId, setMeId] = useState<string>('');      // 내 userid
  const [meNick, setMeNick] = useState<string>('');  // 내 닉네임
  const [resolvedTargetId, setResolvedTargetId] = useState<string>('');
  const [comment, setComment] = useState<string>('');
  const [rating, setRating] = useState<number>(0);   // 0~5

  useEffect(() => {
    (async () => {
      try {
        const keys = ['userid', 'userId', 'id', 'uid', 'nickname', 'nick', 'name', 'displayName'];
        const entries = await AsyncStorage.multiGet(keys);
        const map = Object.fromEntries(entries);
        const userIdGuess = map['userid'] || map['userId'] || map['id'] || map['uid'] || '';
        const nickGuess = map['nickname'] || map['nick'] || map['name'] || map['displayName'] || '';
        setMeId((userIdGuess || '').trim());
        setMeNick((nickGuess || '').trim());
      } catch { }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      if (targetId && String(targetId).trim()) {
        setResolvedTargetId(String(targetId).trim());
        return;
      }
      if (targetNick && String(targetNick).trim()) {
        try {
          const r = await axios.get(`${SERVER}/reviews/resolve-user`, {
            params: { nickname: String(targetNick).trim() },
          });
          if (r.data?.success && r.data?.user?.userid) {
            setResolvedTargetId(r.data.user.userid);
            return;
          }
          setResolvedTargetId(String(targetNick).trim());
        } catch {
          setResolvedTargetId(String(targetNick).trim());
        }
      }
    })();
  }, [targetId, targetNick]);

  const ensureMyUserid = useCallback(async (): Promise<string> => {
    if (meId && meId.trim()) return meId.trim();

    if (meNick && meNick.trim()) {
      try {
        const r = await axios.get(`${SERVER}/reviews/resolve-user`, {
          params: { nickname: meNick.trim() },
        });
        if (r.data?.success && r.data?.user?.userid) {
          setMeId(r.data.user.userid);
          return r.data.user.userid;
        }
      } catch { }
    }
    return '';
  }, [meId, meNick]);

  const readyState = useMemo(() => {
    return {
      meReady: !!(meId?.trim() || meNick?.trim()),
      targetReady: !!resolvedTargetId?.trim(),
      commentReady: !!comment?.trim(),
    };
  }, [meId, meNick, resolvedTargetId, comment]);

  const submit = useCallback(async () => {
    Keyboard.dismiss();

    const ensuredMeId = await ensureMyUserid();
    if (!ensuredMeId) return Alert.alert('입력 확인', '내 계정 정보를 확인할 수 없습니다. 다시 로그인해 주세요.');
    if (!resolvedTargetId?.trim()) return Alert.alert('입력 확인', '대상 사용자 확인 중입니다. 잠시 후 다시 시도해 주세요.');
    if (!comment.trim()) return Alert.alert('입력 확인', '후기 내용을 입력해 주세요.');

    try {
      const r = await axios.post(`${SERVER}/reviews`, {
        reviewerId: ensuredMeId,
        targetId: resolvedTargetId.trim(),
        comment: comment.trim(),
        rating,
      });
      if (r.data?.success) {
        Alert.alert('완료', '후기가 등록되었습니다.', [{ text: '확인', onPress: () => nav.goBack() }]);
      } else {
        Alert.alert('실패', r.data?.message || '후기 등록에 실패했습니다.');
      }
    } catch (e: any) {
      Alert.alert('실패', e?.response?.data?.message || '네트워크 또는 서버 오류가 발생했습니다.');
    }
  }, [comment, rating, resolvedTargetId, ensureMyUserid, nav]);

  const Star = ({ filled, onPress }: { filled: boolean; onPress: () => void }) => (
    <TouchableOpacity onPress={onPress} style={{ paddingHorizontal: 2 }}>
      <Text style={[styles.star, filled && styles.starFilled]}>{filled ? '★' : '☆'}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>후기 작성</Text>

      <View style={styles.starRow}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} filled={i < rating} onPress={() => setRating(i + 1)} />
        ))}
        <TouchableOpacity onPress={() => setRating(0)} style={{ marginLeft: 8 }}>
          <Text style={styles.reset}>0점</Text>
        </TouchableOpacity>
        <Text style={styles.ratingText}>{rating} / 5</Text>
      </View>

      <TextInput
        style={styles.input}
        value={comment}
        onChangeText={setComment}
        placeholder="후기를 입력해주세요"
        multiline
        textAlignVertical="top"
      />

      <TouchableOpacity
        style={[styles.btn, !(readyState.meReady && readyState.targetReady && readyState.commentReady) && { opacity: 0.7 }]}
        onPress={submit}
        activeOpacity={0.85}
      >
        <Text style={styles.btnText}>등록</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 18 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 12, color: '#111' },
  starRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  star: { fontSize: 28, color: '#bbb' },
  starFilled: { color: '#f2b01e' },
  reset: { color: '#555', fontSize: 12 },
  ratingText: { marginLeft: 8, color: '#333' },
  input: {
    minHeight: 140,
    borderWidth: 1,
    borderColor: '#d7d7d7',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
    color: '#000',
  },
  btn: { backgroundColor: ACCENT, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#000', fontWeight: '800', fontSize: 16 },
});