// Updated NoticeScreen with navigation to NoticeDetail

import { CommonActions, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import axios from 'axios';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Image,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import { RootStackParamList } from '../App';

// 타입 설정
interface Notice {
    id: number;
    title: string;
    content: string;
    date?: string;
}

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Notice'>;

export default function NoticeScreen() {
    const navigation = useNavigation<NavigationProp>();
    const [notices, setNotices] = useState<Notice[]>([]);
    const [loading, setLoading] = useState(true);
    const [showMenu, setShowMenu] = useState(false);
    const [showLogoutModal, setShowLogoutModal] = useState(false);

    const toggleMenu = () => setShowMenu(prev => !prev);
    const closeMenu = () => setShowMenu(false);

    const handleLogoutConfirm = () => {
        setShowLogoutModal(false);
        navigation.dispatch(
            CommonActions.reset({ index: 0, routes: [{ name: 'Home' }] })
        );
    };

    useEffect(() => {
        const fetchNotices = async () => {
            try {
                const res = await axios.get('http://localhost:5000/notices');
                if (res.data.success && Array.isArray(res.data.notices)) {
                    setNotices(res.data.notices);
                } else {
                    setNotices([]);
                }
            } catch (err) {
                console.error('공지사항 로딩 실패:', err);
                setNotices([]);
            } finally {
                setLoading(false);
            }
        };
        fetchNotices();
    }, []);

    if (loading) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color="#2ede6e" />
            </View>
        );
    }

    return (
        <Pressable onPress={closeMenu} style={styles.safeArea}>
            <View style={styles.screen}>
                <View style={styles.headerWrapper}>
                    <Text style={styles.header}>공지사항</Text>
                    <TouchableOpacity onPress={toggleMenu}>
                        <Image source={require('../assets/menu.png')} style={styles.menuIcon} />
                    </TouchableOpacity>
                </View>

                {showMenu && (
                    <View style={styles.dropdownMenu}>
                        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('Profile')}>
                            <Text style={styles.menuItemText}>👤 프로필</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.menuItem} onPress={() => setShowLogoutModal(true)}>
                            <Text style={styles.menuItemText}>⎻ 로그아웃</Text>
                        </TouchableOpacity>
                    </View>
                )}

                <ScrollView contentContainerStyle={styles.container}>
                    {notices.length > 0 ? (
                        notices.map((notice) => (
                            <TouchableOpacity
                                key={notice.id}
                                style={styles.card}
                                onPress={() => navigation.navigate('NoticeDetail', { notice })}
                            >
                                <View>
                                    <Text style={styles.title}>{notice.title}</Text>
                                    <Text style={styles.date}>{notice.date?.slice(0, 10)}</Text>
                                </View>
                                <Text style={styles.arrow}>{'>'}</Text>
                            </TouchableOpacity>
                        ))
                    ) : (
                        <Text style={styles.empty}>공지사항이 없습니다.</Text>
                    )}
                </ScrollView>

                <Modal
                    transparent={true}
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
                                <TouchableOpacity style={styles.modalButtonCancel} onPress={() => setShowLogoutModal(false)}>
                                    <Text style={styles.modalButtonText}>취 소</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            </View>
        </Pressable>
    );
}

// styles (생략 안함) 동일하게 유지
const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
        backgroundColor: '#d9d9d9',
    },
    screen: {
        flex: 1,
        backgroundColor: '#d9d9d9',
    },
    headerWrapper: {
        backgroundColor: '#d9d9d9',
        height: 60,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
    },
    header: {
        fontSize: 20,
        fontWeight: 'bold',
    },
    menuIcon: {
        width: 24,
        height: 24,
        resizeMode: 'contain',
    },
    container: {
        padding: 20,
    },
    card: {
        backgroundColor: '#fff',
        borderRadius: 16,
        paddingVertical: 16,
        paddingHorizontal: 20,
        marginBottom: 14,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    title: {
        fontWeight: 'bold',
        fontSize: 14,
    },
    date: {
        fontStyle: 'italic',
        fontSize: 12,
        color: '#000',
    },
    arrow: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#000',
    },
    empty: {
        textAlign: 'center',
        fontSize: 16,
        marginTop: 40,
        color: '#555',
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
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
    menuItem: {
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderColor: '#5fd88a',
    },
    menuItemText: {
        fontSize: 16,
        color: '#000',
    },
    modalBackground: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContainer: {
        backgroundColor: '#fff',
        borderRadius: 10,
        padding: 20,
        width: '80%',
        alignItems: 'center',
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        marginBottom: 10,
    },
    modalDivider: {
        height: 1,
        backgroundColor: '#aaa',
        alignSelf: 'stretch',
        marginBottom: 10,
    },
    modalContent: {
        fontSize: 16,
        marginBottom: 20,
    },
    modalButtonRow: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        width: '100%',
    },
    modalButtonConfirm: {
        backgroundColor: '#2ede6e',
        paddingVertical: 10,
        paddingHorizontal: 30,
        borderRadius: 10,
    },
    modalButtonCancel: {
        backgroundColor: '#f58b8b',
        paddingVertical: 10,
        paddingHorizontal: 30,
        borderRadius: 10,
    },
    modalButtonText: {
        color: '#000',
        fontSize: 16,
    },
});
