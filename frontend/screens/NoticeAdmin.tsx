// ✅ NoticeAdmin.tsx (navigate to Report screen)
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
// 상단 import에 추가
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
    Alert,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';

interface Notice {
  id: number;
  title: string;
  content: string;
  date: string;
}

const API_URL = 'http://localhost:5000';

const NoticeAdmin = () => {
  const navigation = useNavigation<any>();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [notices, setNotices] = useState<Notice[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  const fetchNotices = async () => {
    try {
      const res = await fetch(`${API_URL}/notices`);
      const data = await res.json();
      if (data.success && Array.isArray(data.notices)) {
        setNotices(data.notices);
      } else {
        throw new Error('Invalid response');
      }
    } catch (error) {
      console.error('공지사항 불러오기 실패:', error);
      Alert.alert('오류', '공지사항을 불러오는 중 문제가 발생했습니다.');
      setNotices([]);
    }
  };

  useEffect(() => {
    fetchNotices();
  }, []);

  const handleSubmit = async () => {
    if (!title || !content) return;
    const method = editingId ? 'PUT' : 'POST';
    const url = editingId ? `${API_URL}/notices/${editingId}` : `${API_URL}/notices`;

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.message || '저장 실패');
    } catch (err) {
      console.error('공지사항 저장 실패:', err);
      Alert.alert('오류', '공지사항 저장 중 문제가 발생했습니다.');
    }

    setTitle('');
    setContent('');
    setEditingId(null);
    setModalVisible(false);
    fetchNotices();
  };

  const handleEdit = (notice: Notice) => {
    setTitle(notice.title);
    setContent(notice.content);
    setEditingId(notice.id);
    setModalVisible(true);
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`${API_URL}/notices/${id}`, { method: 'DELETE' });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.message || '삭제 실패');
      fetchNotices();
      setModalVisible(false);
    } catch (error) {
      console.error('삭제 실패:', error);
      Alert.alert('오류', '삭제 중 문제가 발생했습니다.');
    }
  };

  const closeModal = () => {
    setTitle('');
    setContent('');
    setEditingId(null);
    setModalVisible(false);
  };
// 컴포넌트 내부 상단에 추가
const insets = useSafeAreaInsets();
// 버튼을 얼마나 '위로 올릴지' 조절 (숫자 키워 올리면 더 위로 올라감)
const BUTTON_RAISE = 64; // px 정도 위로
const BUTTON_BOTTOM = (insets.bottom || 0) + BUTTON_RAISE;



  return (
    <View style={styles.container}>
     {/* FlatList를 다음처럼 변경 (겹침 방지용 패딩 추가) */}
<FlatList
  data={notices}
  keyExtractor={(item) => String(item.id)}
  renderItem={({ item }) => (
    <View style={styles.noticeCard}>
      <View>
        <Text style={styles.noticeTitle}>{item.title}</Text>
        <Text style={styles.noticeDate}>{item.date.slice(0, 16)}</Text>
      </View>
      <TouchableOpacity style={styles.detailBtn} onPress={() => handleEdit(item)}>
        <Text style={styles.detailArrow}>{'>'}</Text>
      </TouchableOpacity>
    </View>
  )}
  ListFooterComponent={<View style={{ height: 8 }} />}
  // ⬇️ 상단 12 내려주고, 하단 여백은 버튼 높이 + 48 정도로 축소
  contentContainerStyle={{ paddingTop: 30, paddingBottom: BUTTON_BOTTOM + 48 }}
/>


      {/* ✅ 하단 두 개 버튼 (공지 등록 / 신고 내역 확인) */}
<View style={[styles.buttonRow, { bottom: BUTTON_BOTTOM }]}>
  <TouchableOpacity
    style={[styles.actionBtn, styles.registerBtn, styles.halfBtn]}
    onPress={() => {
      setTitle('');
      setContent('');
      setEditingId(null);
      setModalVisible(true);
    }}
  >
    <Text style={styles.actionText}>공지 등록하기</Text>
  </TouchableOpacity>

  <TouchableOpacity
    style={[styles.actionBtn, styles.reportBtn, styles.halfBtn]}
    onPress={() => navigation.navigate('Report')}
  >
    <Text style={styles.actionText}>신고 내역 확인하기</Text>
  </TouchableOpacity>
</View>
      {/* 공지 등록/수정 모달 */}
      <Modal visible={modalVisible} animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{editingId ? '공지 수정하기' : '공지 등록하기'}</Text>
            <TouchableOpacity onPress={closeModal}>
              <Text style={styles.closeBtn}>✕</Text>
            </TouchableOpacity>
          </View>

          <Text>작성날짜: {new Date().toISOString().slice(0, 10)}</Text>

          <Text style={styles.inputLabel}>제목</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="제목을 입력하세요"
          />

          <Text style={styles.inputLabel}>내용</Text>
          <TextInput
            style={styles.textarea}
            value={content}
            onChangeText={setContent}
            placeholder="내용을 입력하세요"
            multiline
          />

          {editingId ? (
            <>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit}>
                <Text style={styles.submitText}>공지 수정하기</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(editingId)}>
                <Text style={styles.submitText}>공지 삭제하기</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit}>
              <Text style={styles.submitText}>공지 등록하기</Text>
            </TouchableOpacity>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

export default NoticeAdmin;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ddd',
    padding: 16,
  },
  noticeCard: {
    flexDirection: 'row',
    backgroundColor: 'white',
    padding: 12,
    marginVertical: 6,
    borderRadius: 12,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noticeTitle: {
    fontWeight: 'bold',
  },
  noticeDate: {
    fontStyle: 'italic',
  },
  detailBtn: {
    paddingHorizontal: 10,
  },
  detailArrow: {
    fontSize: 24,
  },

  // ✅ 하단 버튼 영역
buttonRow: {
  position: 'absolute',   // ✅ 중요
  left: 16,
  right: 16,
  // bottom은 컴포넌트에서 { bottom: BUTTON_BOTTOM }로 주입
  flexDirection: 'row',
  justifyContent: 'space-between',
},
  actionBtn: {
    padding: 12,
    borderRadius: 30,
    alignItems: 'center',
  },
  halfBtn: {
    width: '48%',
  },
  registerBtn: {
    backgroundColor: '#2ecc71',
  },
  reportBtn: {
    backgroundColor: '#3498db',
  },
  actionText: {
    fontSize: 16,
    color: 'black',
    fontWeight: '600',
  },

  // 모달/입력 스타일
  modalContainer: {
    flex: 1,
    padding: 20,
    backgroundColor: '#ccc',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  closeBtn: {
    fontSize: 26,
    padding: 8,
  },
  inputLabel: {
    marginTop: 12,
  },
  input: {
    backgroundColor: 'white',
    padding: 8,
    borderRadius: 4,
    marginBottom: 8,
  },
  textarea: {
    backgroundColor: 'white',
    padding: 8,
    borderRadius: 4,
    height: 120,
    marginBottom: 8,
  },
  submitBtn: {
    backgroundColor: '#2ecc71',
    padding: 12,
    borderRadius: 30,
    alignItems: 'center',
    marginTop: 16,
  },
  deleteBtn: {
    backgroundColor: '#e74c3c',
    padding: 12,
    borderRadius: 30,
    alignItems: 'center',
    marginTop: 12,
  },
  submitText: {
    fontSize: 18,
    color: 'black',
  },
});
