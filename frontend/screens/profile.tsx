// screens/profile.tsx  (기존 코드 유지 + 필요한 부분만 추가)
// ======================================================================
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useNavigation } from '@react-navigation/native'; // [추가]
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { RootStackParamList } from '../App';

const SERVER_URL = 'http://localhost:5000'; // [고정 IP]

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Profile'>;

export default function ProfileScreen() {
    const navigation = useNavigation<NavigationProp>();
    const [userId, setUserId] = useState<number | null>(null);
    const [nickname, setNickname] = useState('');
    const [email, setEmail] = useState('');
    const [rating, setRating] = useState<number>(0);
    const [imageUri, setImageUri] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    // [추가] 평균/개수 상태
    const [avgRating, setAvgRating] = useState<number | null>(null);
    const [ratingCount, setRatingCount] = useState<number>(0);

    useEffect(() => {
        const fetchUser = async () => {
            const id = await AsyncStorage.getItem('userId');
            if (!id) return Alert.alert('오류', '로그인 정보가 없습니다.');

            setUserId(parseInt(id, 10));
            try {
                const res = await axios.get(`${SERVER_URL}/user/${id}`);

                if (!res.data?.user) throw new Error('사용자 정보 없음');

                const { nickname, email, image, rating } = res.data.user;
                setNickname(nickname);
                setEmail(email);
                setImageUri(image);
                setRating(rating ?? 0);
            } catch (err) {
                console.error(err);
                Alert.alert('에러', '사용자 정보를 불러올 수 없습니다.');
            } finally {
                setLoading(false);
            }
        };
        fetchUser();
    }, []);

    // [추가] 평균 조회 함수
    const fetchAverage = useCallback(async (uid: number) => {
        try {
            const r = await axios.get(`${SERVER_URL}/reviews/summary/${uid}`);
            if (r.data?.success) {
                setAvgRating(Number(r.data.avgRating) || 0);
                setRatingCount(Number(r.data.count) || 0);
            }
        } catch {
            setAvgRating(null); // 실패 시 기존 rating 유지
        }
    }, []);

    // [추가] userId 세팅 후 1회 조회
    useEffect(() => {
        if (userId) fetchAverage(userId);
    }, [userId, fetchAverage]);

    // [추가] 화면 포커스마다 재조회(리뷰 작성 후 복귀 시 반영)
    useFocusEffect(
        useCallback(() => {
            if (userId) fetchAverage(userId);
        }, [userId, fetchAverage])
    );

    const handleImageUpload = async () => {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert('권한 필요', '이미지 접근 권한이 필요합니다.');
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 1,
        });

        if (!result.canceled && result.assets.length > 0 && userId) {
            const asset = result.assets[0];

            const formData = new FormData();
            formData.append('image', {
                uri: Platform.OS === 'ios' ? asset.uri.replace('file://', '') : asset.uri,
                type: 'image/jpeg',
                name: asset.fileName || 'profile.jpg',
            } as any);

            try {
                const res = await axios.post(`${SERVER_URL}/user/upload/${userId}`, formData, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });

                if (res.data.success && res.data.image) {
                    setImageUri(res.data.image);
                    Alert.alert('성공', '프로필 이미지가 변경되었습니다.');
                }
            } catch (err) {
                console.error(err);
                Alert.alert('에러', '이미지를 업로드할 수 없습니다.');
            }
        }
    };

    if (loading) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color="#2ede6e" />
            </View>
        );
    }

    // [추가] 표시용 값(평균 우선)
    const displayRating: number = (avgRating ?? rating) || 0;

    return (
        <View style={styles.container}>
            <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate('Main')}>
                <Text style={styles.backButtonText}>←</Text>
            </TouchableOpacity>

            <View style={styles.profileSection}>
                <TouchableOpacity onPress={handleImageUpload}>
                    <Image
                        source={{
                            uri: imageUri ? `${SERVER_URL}${imageUri}` : 'https://yourserver.com/uploads/default-profile.png',
                        }}
                        style={styles.profileImage}
                    />
                </TouchableOpacity>

                <Text style={styles.nickname}>{nickname}</Text>
                <Text style={styles.infoText}>이메일: {email}</Text>
                <Text style={styles.infoText}>
                    ⭐ 별점: {displayRating.toFixed(1)} / 5.0{ratingCount ? ` (${ratingCount})` : ''}
                </Text>

 
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#fff',
        padding: 20,
    },
    backButton: {
        position: 'absolute',
        top: 40,
        left: 20,
        zIndex: 10,
    },
    backButtonText: {
        fontSize: 28,
        color: '#000',
    },
    profileSection: {
        alignItems: 'center',
        marginTop: 100,
    },
    profileImage: {
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: '#ccc',
    },
    nickname: {
        fontSize: 20,
        marginTop: 10,
        fontWeight: 'bold',
    },
    infoText: {
        fontSize: 14,
        marginTop: 4,
        color: '#333',
    },
    editButton: {
        marginTop: 20,
        backgroundColor: '#2ede6e',
        paddingVertical: 10,
        paddingHorizontal: 24,
        borderRadius: 6,
    },
    editButtonText: {
        fontSize: 14,
        color: '#000',
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
});