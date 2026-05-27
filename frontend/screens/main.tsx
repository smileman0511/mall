// path: screens/HomeScreen_3x3.tsx
import { CommonActions, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import {
    Keyboard,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';
import { RootStackParamList } from '../App';

interface ExtendedNavigationProp
    extends NativeStackNavigationProp<RootStackParamList, 'Home'> {
    navigate: <T extends keyof RootStackParamList>(
        screen: T,
        params?: RootStackParamList[T],
    ) => void;
}

interface Notice {
    id: number;
    title: string;
    date: string;
}

const API_URL = 'http://localhost:5000';
const NOTICE_INDENT = 12; // why: 공지 영역을 "조금" 오른쪽으로 이동시킬 오프셋

type IconProps = { size?: number; color?: string };

const TshirtIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
            d="M9 3l-3 2-2 1 2 3v10h12V9l2-3-2-1-3-2-2 2h-2L9 3z"
            stroke={color}
            strokeWidth={1.6}
            strokeLinejoin="round"
        />
    </Svg>
);

const PhoneIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x="7" y="2.5" width="10" height="19" rx="2" stroke={color} strokeWidth={1.6} />
        <Circle cx="12" cy="18.5" r="0.9" fill={color} />
        <Rect x="9" y="5" width="6" height="1.4" rx="0.7" fill={color} />
    </Svg>
);

const HomeIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M3 10.5L12 4l9 6.5" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
        <Rect x="5" y="10.5" width="14" height="9.5" rx="1.6" stroke={color} strokeWidth={1.6} />
        <Rect x="10" y="13" width="4" height="7" rx="0.8" stroke={color} strokeWidth={1.2} />
    </Svg>
);

const AppleIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
            d="M12 7.5c-2.2-1.7-6 .2-6 4.1 0 3.7 2.7 6.9 6 6.9s6-3.2 6-6.9c0-3.9-3.8-5.8-6-4.1z"
            stroke={color}
            strokeWidth={1.6}
            strokeLinejoin="round"
        />
        <Path d="M12 5c.6-1 1.7-1.6 3-1.7" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
        <Path d="M9 6c-.5-1.1-1.5-1.7-2.8-1.8" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
);

const BottleIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x="9" y="2.5" width="6" height="3" rx="0.8" stroke={color} strokeWidth={1.6} />
        <Path d="M10 5.5h4v2l2 3.5V21H8V11l2-3.5v-2z" stroke={color} strokeWidth={1.6} />
        <Line x1="9" y1="13" x2="15" y2="13" stroke={color} strokeWidth={1.2} />
    </Svg>
);

const MedIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={1.6} />
        <Line x1="12" y1="7.5" x2="12" y2="16.5" stroke={color} strokeWidth={1.6} />
        <Line x1="7.5" y1="12" x2="16.5" y2="12" stroke={color} strokeWidth={1.6} />
    </Svg>
);

const BookIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M4 5.5h8v13H5.5A1.5 1.5 0 0 1 4 17.5V5.5z" stroke={color} strokeWidth={1.6} />
        <Path d="M20 5.5h-8v13h6.5A1.5 1.5 0 0 0 20 17.5V5.5z" stroke={color} strokeWidth={1.6} />
        <Line x1="8" y1="8" x2="12" y2="8" stroke={color} strokeWidth={1.2} />
    </Svg>
);

const CarIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Polyline points="3,15 5,10 15,10 18,12 20,15" stroke={color} strokeWidth={1.6} fill="none" />
        <Rect x="2.5" y="15" width="19" height="3" rx="1" stroke={color} strokeWidth={1.6} />
        <Circle cx="7" cy="18.5" r="1.7" stroke={color} strokeWidth={1.6} />
        <Circle cx="17" cy="18.5" r="1.7" stroke={color} strokeWidth={1.6} />
    </Svg>
);

const BedIcon = ({ size = 40, color = '#111' }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x="3" y="11" width="18" height="5" rx="1.2" stroke={color} strokeWidth={1.6} />
        <Rect x="5" y="8" width="6" height="3" rx="1" stroke={color} strokeWidth={1.6} />
        <Line x1="3" y1="20" x2="3" y2="16" stroke={color} strokeWidth={1.6} />
        <Line x1="21" y1="20" x2="21" y2="16" stroke={color} strokeWidth={1.6} />
    </Svg>
);
const PowerIcon = ({ size = 18, color = '#111' }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    {/* 전원 심볼: 위쪽 반원 + 중앙 선 */}
    <Path d="M7 7a8 8 0 1 0 10 0" stroke={color} strokeWidth={2} strokeLinecap="round" />
    <Line x1="12" y1="3" x2="12" y2="11" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);
    
type Category = {
    key: string;
    label: string;
    Icon: React.FC<IconProps>;
};

export default function HomeScreen() {
    const [showMenu, setShowMenu] = useState(false);
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [keyword, setKeyword] = useState('');
    const [notices, setNotices] = useState<Notice[]>([]);
    const navigation = useNavigation<ExtendedNavigationProp>();

    // (변경된 부분만) categories 배열 아이콘 매핑 — 다른 코드는 그대로 두세요.
    const categories: Category[] = [
        { key: 'clothes', label: '의류', Icon: TshirtIcon },
        { key: 'electronics', label: '전자기기', Icon: PhoneIcon },
        { key: 'home', label: '주방/생활용품', Icon: HomeIcon },   // 유지
        { key: 'food', label: '음식', Icon: AppleIcon },
        { key: 'beauty', label: '뷰티/미용', Icon: BottleIcon },
        { key: 'medical', label: '도서/티켓', Icon: BookIcon },   // ← 변경
        { key: 'book', label: '가구/인테리어', Icon: BedIcon },    // ← 변경
        { key: 'transport', label: '원룸', Icon: HomeIcon },   // ← 변경
        { key: 'room', label: '기타', Icon: MedIcon },    // ← 변경
    ];

    const fetchNotices = async () => {
        try {
            const res = await fetch(`${API_URL}/notices`);
            const data = await res.json();
            if (data.success && Array.isArray(data.notices)) {
                const sorted = [...data.notices].sort(
                    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
                );
                setNotices(sorted.slice(0, 3));
            }
        } catch (err) {
            console.error('공지사항 불러오기 실패:', err);
        }
    };

    useEffect(() => {
        fetchNotices();
    }, []);

    const toggleMenu = () => setShowMenu((prev) => !prev);
    const closeMenu = () => setShowMenu(false);

    const handleLogoutConfirm = () => {
        setShowLogoutModal(false);
        navigation.dispatch(
            CommonActions.reset({
                index: 0,
                routes: [{ name: 'Home' }],
            }),
        );
    };

    const handleSearch = () => {
        if (!keyword.trim()) return;
        Keyboard.dismiss();
        navigation.navigate('Product_search', { keyword });
    };

    const handleCategoryPress = (categoryLabel: string) => {
        const trimmed = categoryLabel.trim();
        navigation.navigate('Category', { category: trimmed });
    };

    return (
        <Pressable onPress={closeMenu} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
                {/* 헤더 */}
                <View style={styles.header}>
                    <Text
                        style={styles.logoText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                    >
                        <Text style={styles.logoGreen}>Mall</Text>
                        <Text style={styles.logoBlack}> 살려고</Text>
                    </Text>
                    <TouchableOpacity style={styles.menuBtn} onPress={toggleMenu}>
                        <Text style={styles.menuIcon}>≡</Text>
                    </TouchableOpacity>
                </View>

                {showMenu && (
                    <View style={styles.dropdownMenu}>
                        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('Profile')}>
                            <Text style={styles.menuItemText}>👤 프로필</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('ChatList')}>
                            <Text style={styles.menuItemText}>💬 채팅목록</Text>
                        </TouchableOpacity>
                        {/* ⭐ 즐겨찾기 메뉴 항목 */}
                        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('Favorites')}>
                            <Text style={styles.menuItemText}>⭐ 즐겨찾기</Text>
                        </TouchableOpacity>
                      <TouchableOpacity style={styles.menuItem} onPress={() => setShowLogoutModal(true)}>
  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
    <PowerIcon size={18} color="#000" />
    <Text style={[styles.menuItemText, { marginLeft: 8 }]}>로그아웃</Text>
  </View>
</TouchableOpacity>
                    </View>
                )}

                {/* 검색 */}
                <View style={styles.searchBox}>
                    <TextInput
                        placeholder="상품명을 입력하세요."
                        placeholderTextColor="#888"
                        style={styles.searchInput}
                        value={keyword}
                        onChangeText={setKeyword}
                        onSubmitEditing={handleSearch}
                        returnKeyType="search"
                    />
                    <TouchableOpacity onPress={handleSearch}>
                        <Text style={{ fontSize: 18, marginLeft: 10 }}>🔍</Text>
                    </TouchableOpacity>
                </View>

                {/* 3x3 카테고리 */}
                <View style={styles.categoryWrap}>
                    {categories.map(({ key, label, Icon }) => (
                        <TouchableOpacity
                            key={key}
                            style={styles.categoryButton}
                            onPress={() => handleCategoryPress(label)}
                            activeOpacity={0.85}
                        >
                            <View style={styles.categoryContent}>
                                <Icon size={40} color="#111" />
                                <Text style={styles.categoryText}>{label}</Text>
                            </View>
                        </TouchableOpacity>
                    ))}
                </View>

                {/* 공지(왼쪽) + 등록버튼(오른쪽) 행 */}
                <View style={styles.noticeAndUploadRow}>
                    {/* 왼쪽: 공지사항 */}
                    <View style={styles.noticeSectionLeft}>
                        <Text style={styles.noticeTitle} onPress={() => navigation.navigate('Notice')}>
                            공지사항 +
                        </Text>
                        {notices.length === 0 ? (
                            <Text style={styles.noticeText}>등록된 공지사항이 없습니다.</Text>
                        ) : (
                            notices.map((notice) => (
                                <Text key={notice.id} style={styles.noticeText} numberOfLines={1}>
                                    {notice.date.slice(0, 10)}: {notice.title}
                                </Text>
                            ))
                        )}
                    </View>

                    {/* 오른쪽: 상품 등록 버튼 */}
                    <View style={styles.uploadSectionRight}>
                        <TouchableOpacity
                            style={styles.uploadButton}
                            onPress={() => navigation.navigate('product_registration')}
                        >
                            <Text style={styles.uploadButtonText}>➕ 상품 등록하기</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>

            {/* 로그아웃 모달 */}
            <Modal
                transparent
                visible={showLogoutModal}
                animationType="fade"
                onRequestClose={() => setShowLogoutModal(false)}
            >
                <View style={styles.modalBackground}>
                    <View style={styles.modalContainer}>
                        <Text style={styles.modalTitle}>로그아웃 확인 안내</Text>
                        <View style={styles.modalDivider} />
                        <Text style={styles.modalContent}>정말로 로그아웃하시겠습니까?</Text>
                        <View style={styles.modalButtonRow}>
                            <TouchableOpacity style={styles.modalButtonConfirm} onPress={handleLogoutConfirm}>
                                <Text style={styles.modalButtonText}>확 인</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.modalButtonCancel}
                                onPress={() => setShowLogoutModal(false)}
                            >
                                <Text style={styles.modalButtonText}>취 소</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    container: { backgroundColor: '#fff', padding: 20, paddingTop: 60, flexGrow: 1 },

    // 헤더
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 20,
    },
    logoText: {
        flex: 1,
        fontSize: 28,
        fontWeight: '900',
        fontStyle: 'italic',
        includeFontPadding: false,
    },
    logoGreen: { color: '#2ede6e' },
    logoBlack: { color: '#000' },
    menuBtn: {
        marginLeft: 12,
        paddingHorizontal: 4,
        paddingVertical: 2,
    },
    favBtn: {
        marginLeft: 6,
        paddingHorizontal: 4,
        paddingVertical: 2,
    },
    menuIcon: { fontSize: 28 },

    // 검색
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#000',
        borderRadius: 20,
        paddingHorizontal: 10,
        paddingVertical: 5,
        marginVertical: 20,
    },
    searchInput: { flex: 1, paddingVertical: 6, paddingHorizontal: 8, color: '#000' },

    // 3x3 그리드
    categoryWrap: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 14,
    },
    categoryButton: {
        backgroundColor: '#a4f7a4',
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        flexBasis: '31%',
        maxWidth: '31%',
        minHeight: 100,
        paddingVertical: 10,
        paddingHorizontal: 4,
    },
    categoryContent: { alignItems: 'center', justifyContent: 'center' },
    categoryText: { marginTop: 6, fontSize: 14, fontWeight: '700', color: '#000' },

    // 공지 + 버튼 (가로 배치)
    noticeAndUploadRow: {
        marginTop: 40,
        marginBottom: 10,
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        columnGap: 12,
    },
    noticeSectionLeft: {
        flex: 1,
        minWidth: 0,
        marginLeft: NOTICE_INDENT, // why: 공지 영역을 살짝 오른쪽으로(미세 이동)
    },
    uploadSectionRight: {
        justifyContent: 'flex-start',
        alignItems: 'flex-end',
        minWidth: 140,
    },

    uploadButton: {
        backgroundColor: '#2ede6e',
        paddingVertical: 15,
        paddingHorizontal: 16,
        borderRadius: 8,
        alignItems: 'center',
    },
    uploadButtonText: {
        fontSize: 16,
        color: '#000',
        fontWeight: 'bold',
    },

    noticeTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        marginBottom: 10,
        color: '#000',
    },
    noticeText: {
        fontSize: 14,
        marginBottom: 6,
        color: '#333',
    },

    // 드롭다운
    dropdownMenu: {
        position: 'absolute',
        top: 60,
        right: 20,
        backgroundColor: '#a4f7a4',
        borderRadius: 10,
        zIndex: 10,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
        elevation: 5,
    },
    menuItem: { paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: '#5fd88a' },
    menuItemText: { fontSize: 16, color: '#000' },

    // 모달
    modalBackground: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.4)', justifyContent: 'center', alignItems: 'center' },
    modalContainer: { backgroundColor: '#fff', borderRadius: 10, padding: 20, width: '80%', alignItems: 'center' },
    modalTitle: { fontSize: 16, fontWeight: 'bold', marginBottom: 10, color: '#000' },
    modalDivider: { height: 1, backgroundColor: '#aaa', alignSelf: 'stretch', marginBottom: 10 },
    modalContent: { fontSize: 16, marginBottom: 20, color: '#000' },
    modalButtonRow: { flexDirection: 'row', justifyContent: 'space-around', width: '100%' },
    modalButtonConfirm: { backgroundColor: '#2ede6e', paddingVertical: 10, paddingHorizontal: 30, borderRadius: 10 },
    modalButtonCancel: { backgroundColor: '#f58b8b', paddingVertical: 10, paddingHorizontal: 30, borderRadius: 10 },
    modalButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#000',
    },
});
