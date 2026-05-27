// path: screens/product_modification.tsx
// screens/product_modification.tsx
import { useNavigation, useRoute } from '@react-navigation/native';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import React, { useMemo, useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const SERVER = 'http://localhost:5000';
const ACCENT = '#2ede6e';

// 등록 페이지와 동일한 카테고리 선택 목록
const CATEGORIES = ['의류', '전자기기', '주방/생활용품', '음식', '뷰티/미용', '도서/티켓', '가구/인테리어', '원룸', '기타'];

type RouteParams = {
  productId: number;
  initial?: {
    title: string;
    description: string;
    category: string;
    price: number;
    quantity: number;
    is_auction: 0 | 1;
    images?: string[];
  };
};

export default function ProductModificationScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { productId, initial } = (route.params || {}) as RouteParams;

  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [category, setCategory] = useState(initial?.category || '');
  const [price, setPrice] = useState(String(initial?.price ?? 0));
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 1));
  const [isAuction, setIsAuction] = useState<number>(initial?.is_auction ?? 0);
  const [pickedImages, setPickedImages] = useState<string[]>([]); // 새로 고른 이미지 (로컬 uri)
  const [catModalVisible, setCatModalVisible] = useState(false); // 카테고리 선택 모달

  const hasNewImages = pickedImages.length > 0;
  const previewImages = useMemo(() => {
    if (hasNewImages) return pickedImages;
    return initial?.images || [];
  }, [hasNewImages, pickedImages, initial?.images]);

  const pickImages = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('권한 필요', '사진 라이브러리 접근 권한이 필요합니다.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 3,
      quality: 0.9,
    });
    if (res.canceled) return;
    const uris = (res.assets || []).slice(0, 3).map(a => a.uri);
    setPickedImages(uris);
  };

  const onSave = async () => {
    try {
      if (!title.trim()) return Alert.alert('확인', '제목을 입력해 주세요.');
      if (!category.trim()) return Alert.alert('확인', '카테고리를 입력해 주세요.');
      const form = new FormData();
      form.append('title', title);
      form.append('description', description);
      form.append('category', category);
      form.append('price', String(Number(price || '0')));
      form.append('quantity', String(Number(quantity || '1')));
      form.append('is_auction', String(isAuction ? 1 : 0));

      // 새로 선택한 이미지가 있으면 파일로 업로드 (기존 이미지는 서버에서 교체됨)
      if (pickedImages.length > 0) {
        for (let i = 0; i < pickedImages.length; i++) {
          const uri = pickedImages[i];
          const name = `image_${i + 1}.jpg`;

          if (Platform.OS === 'web') {
            // 웹은 Blob 필요
            const blob = await (await fetch(uri)).blob();
            form.append('images', blob, name);
          } else {
            // iOS/Android (RN): any 캐스팅으로 해결
            form.append('images', { uri, name, type: 'image/jpeg' } as any);
          }
        }
      }

      await axios.put(`${SERVER}/products/${productId}`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      Alert.alert('완료', '상품 정보가 수정되었습니다.', [
        {
          text: '확인',
          onPress: () => {
            navigation.goBack(); // 상세 화면으로 복귀 → focus 시 자동 재조회
          },
        },
      ]);
    } catch (e: any) {
      Alert.alert('오류', e?.response?.data?.message || '수정에 실패했습니다.');
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Text style={styles.label}>상품명</Text>
      <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="상품명을 입력하세요" />

      <Text style={styles.label}>가격</Text>
      <TextInput
        value={price}
        onChangeText={(t) => setPrice(t.replace(/[^0-9]/g, ''))}
        style={styles.input}
        placeholder="가격" keyboardType="numeric"
      />

      <Text style={styles.label}>수량</Text>
      <TextInput
        value={quantity}
        onChangeText={(t) => setQuantity(t.replace(/[^0-9]/g, ''))}
        style={styles.input}
        placeholder="수량" keyboardType="numeric"
      />

      <Text style={styles.label}>카테고리</Text>
      <TouchableOpacity style={styles.input} onPress={() => setCatModalVisible(true)}>
        <Text style={{ color: category ? '#000' : '#999' }}>{category || '카테고리 선택'}</Text>
      </TouchableOpacity>

      <Text style={styles.label}>설명</Text>
      <TextInput
        value={description} onChangeText={setDescription}
        style={[styles.input, { height: 120 }]} placeholder="설명을 입력하세요"
        multiline
      />

      <Text style={styles.label}>경매 사용</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TouchableOpacity
          style={[styles.toggle, isAuction ? styles.toggleOn : styles.toggleOff]}
          onPress={() => setIsAuction(isAuction ? 0 : 1)}
        >
          <Text style={[styles.toggleText, { color: isAuction ? '#000' : '#666' }]}>
            {isAuction ? 'ON' : 'OFF'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={pickImages} style={styles.pickBtn}>
          <Text style={{ fontWeight: '700' }}>이미지 선택 (최대 3장)</Text>
        </TouchableOpacity>
      </View>

      {previewImages.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {previewImages.map((u, i) => (
            <Image key={`${u}-${i}`} source={{ uri: u }} style={{ width: 100, height: 100, borderRadius: 8 }} />
          ))}
        </View>
      )}

      <TouchableOpacity onPress={onSave} style={styles.saveBtn} activeOpacity={0.85}>
        <Text style={styles.saveText}>수정</Text>
      </TouchableOpacity>

      {/* 카테고리 선택 모달 */}
      <Modal visible={catModalVisible} transparent animationType="fade" onRequestClose={() => setCatModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {CATEGORIES.map((cat) => (
              <Pressable
                key={cat}
                onPress={() => {
                  setCategory(cat);
                  setCatModalVisible(false);
                }}
              >
                <Text style={styles.modalItem}>{cat}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setCatModalVisible(false)}>
              <Text style={styles.cancelBtn}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: 10, marginBottom: 6, color: '#555', fontWeight: '700' },
  input: {
    borderWidth: 1, borderColor: '#ddd', borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff',
  },
  toggle: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1 },
  toggleOn: { backgroundColor: ACCENT, borderColor: '#b9f3d0' },
  toggleOff: { backgroundColor: '#f2f2f2', borderColor: '#e5e5e5' },
  toggleText: { fontWeight: '700' },
  pickBtn: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
    backgroundColor: '#f4f4f4', borderWidth: 1, borderColor: '#e9e9e9',
  },
  saveBtn: {
    marginTop: 18, backgroundColor: ACCENT, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', height: 50,
  },
  saveText: { fontWeight: '800', fontSize: 16, color: '#000' },

  // 카테고리 선택 모달 스타일
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', padding: 20, borderRadius: 10, width: '80%' },
  modalItem: { fontSize: 18, padding: 10, color: '#000' },
  cancelBtn: { textAlign: 'center', padding: 10, color: 'red', fontWeight: 'bold' },
});
