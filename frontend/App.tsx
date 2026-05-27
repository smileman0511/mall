import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from './screens/Home';
import SigninScreen from './screens/signin';
import SignupScreen from './screens/signup';
// 필요한 다른 화면들도 여기서 import 해주세요!

const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Home">
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Signin" component={SigninScreen} />
        <Stack.Screen name="Signup" component={SignupScreen} />
        {/* 나중에 다른 화면들도 여기에 추가하세요 */}
      </Stack.Navigator>
    </NavigationContainer>
  );
}