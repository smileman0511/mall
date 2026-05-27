// screens/NoticeDetail.tsx
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { Platform, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RootStackParamList } from '../App';

// 라우트와 내비게이션 타입 정의
type NoticeDetailRouteProp = RouteProp<RootStackParamList, 'NoticeDetail'>;
type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

export default function NoticeDetailScreen() {
    const route = useRoute<NoticeDetailRouteProp>();
    const navigation = useNavigation<NavigationProp>();
    const { notice } = route.params;

    return (
        <View style={styles.safeArea}>
            <View style={styles.headerWrapper}>
                <Text style={styles.header}>공지사항 상세</Text>
                <TouchableOpacity onPress={() => navigation.goBack()}>
                    <Text style={styles.backButton}>{'< 뒤로가기'}</Text>
                </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.container}>
                <Text style={styles.title}>{notice.title}</Text>
                <Text style={styles.date}>{notice.date?.slice(0, 10)}</Text>
                <Text style={styles.content}>{notice.content}</Text>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
        backgroundColor: '#f3f3f3',
    },
    headerWrapper: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 20,
        backgroundColor: '#d9d9d9',
    },
    header: {
        fontSize: 20,
        fontWeight: 'bold',
    },
    backButton: {
        fontSize: 16,
        color: '#007bff',
    },
    container: {
        padding: 20,
    },
    title: {
        fontSize: 22,
        fontWeight: 'bold',
        marginBottom: 10,
    },
    date: {
        fontSize: 14,
        color: '#888',
        marginBottom: 20,
    },
    content: {
        fontSize: 16,
        lineHeight: 24,
        color: '#333',
    },
});
