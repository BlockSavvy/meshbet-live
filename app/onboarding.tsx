import { useState, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ImageBackground,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ScrollView,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Colors } from "@/constants/Colors";
import { cn } from "@/lib/utils";
import { deviceKeyService } from "@/lib/services/deviceKey";
import { bitchatService } from "@/lib/services/bitchat";
import { persistMeshNicknameFromUsername } from "@/lib/services/identity";

type StepData = {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  desc: string;
  action: string;
  isInput?: boolean;
};

const steps: StepData[] = [
  {
    icon: "wifi",
    iconColor: Colors.primary,
    title: "Mesh Network",
    desc: "Connect to nearby viewing parties over Bluetooth mesh chat, even without internet.",
    action: "Enable Mesh Mode",
  },
  {
    icon: "trophy",
    iconColor: Colors.secondary,
    title: "Free Fan Picks",
    desc: "Call the winner with friends and score points on a nearby leaderboard. No currency of any kind.",
    action: "Continue",
  },
  {
    icon: "shield-checkmark",
    iconColor: Colors.accentForeground,
    title: "Set Identity",
    desc: "Choose your mesh handle for viewing-party chat and free fan picks.",
    action: "Enter The Party",
    isInput: true,
  },
];

export default function OnboardingScreen() {
  const [step, setStep] = useState(0);
  const [username, setUsername] = useState("");
  const [meshEnabled, setMeshEnabled] = useState(false);
  const [picksReady, setPicksReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const successAnim = useRef(new Animated.Value(0)).current;

  const animateTransition = (direction: "next" | "prev", callback: () => void) => {
    const exitValue = direction === "next" ? -50 : 50;
    const enterValue = direction === "next" ? 50 : -50;

    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 0, duration: 150, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: exitValue, duration: 150, useNativeDriver: true }),
    ]).start(() => {
      callback();
      slideAnim.setValue(enterValue);
      successAnim.setValue(0);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.spring(slideAnim, { toValue: 0, tension: 100, friction: 10, useNativeDriver: true }),
      ]).start();
    });
  };

  const showSuccess = (onComplete: () => void) => {
    Animated.sequence([
      Animated.timing(successAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.delay(800),
    ]).start(onComplete);
  };

  const handleStep0 = async () => {
    setLoading(true);
    try {
      await bitchatService.initialize();
      await AsyncStorage.setItem("mesh_enabled", "true");
      setMeshEnabled(true);
      setLoading(false);
      showSuccess(() => {
        animateTransition("next", () => setStep(1));
      });
    } catch (error) {
      setLoading(false);
      Alert.alert("Error", "Failed to enable mesh mode. Please try again.");
    }
  };

  const handleStep1 = async () => {
    setLoading(true);
    try {
      await deviceKeyService.ensureKey();
      setPicksReady(true);
      setLoading(false);
      showSuccess(() => {
        animateTransition("next", () => setStep(2));
      });
    } catch (error) {
      setLoading(false);
      Alert.alert("Error", "Failed to prepare this device. Please try again.");
    }
  };

  const handleStep2 = async () => {
    if (!username.trim()) {
      Alert.alert("Username Required", "Please enter a username to continue.");
      return;
    }

    setLoading(true);
    try {
      await AsyncStorage.setItem("username", username.trim());
      await persistMeshNicknameFromUsername(username.trim());
      await AsyncStorage.setItem("onboarding_complete", "true");
      router.replace("/(tabs)");
    } catch (error) {
      Alert.alert("Error", "Failed to save settings. Please try again.");
      setLoading(false);
    }
  };

  const nextStep = () => {
    if (step === 0) handleStep0();
    else if (step === 1) handleStep1();
    else handleStep2();
  };

  const currentStep = steps[step];
  const isStepComplete = (step === 0 && meshEnabled) || (step === 1 && picksReady);

  return (
    <ImageBackground source={require("../assets/images/cyberpunk-bg.png")} className="flex-1" resizeMode="cover">
      <View className="flex-1 bg-black/80">
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1">
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            <View className="flex-1 justify-center items-center px-6 pt-10">
              <Animated.View
                style={{ opacity: fadeAnim, transform: [{ translateX: slideAnim }] }}
                className="items-center w-full"
              >
                <View
                  className="w-24 h-24 rounded-full items-center justify-center mb-6"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.05)",
                    borderWidth: 1,
                    borderColor: isStepComplete ? Colors.green : "rgba(255,255,255,0.1)",
                    shadowColor: currentStep.iconColor,
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: 0.5,
                    shadowRadius: 20,
                  }}
                >
                  <Animated.View style={{ opacity: successAnim, position: "absolute" }}>
                    <Ionicons name="checkmark-circle" size={48} color={Colors.green} />
                  </Animated.View>
                  <Animated.View
                    style={{
                      opacity: successAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                    }}
                  >
                    <Ionicons name={currentStep.icon} size={48} color={currentStep.iconColor} />
                  </Animated.View>
                </View>

                <Text className="text-3xl font-bold text-white text-center mb-3">{currentStep.title}</Text>
                <Text className="text-center leading-6 max-w-xs" style={{ color: Colors.mutedForeground }}>
                  {currentStep.desc}
                </Text>

                {currentStep.isInput && (
                  <View className="w-full mt-8">
                    <TextInput
                      value={username}
                      onChangeText={setUsername}
                      placeholder="Enter Username"
                      placeholderTextColor={Colors.mutedForeground}
                      className="w-full h-14 rounded-xl text-center text-lg font-mono"
                      style={{
                        backgroundColor: "rgba(255,255,255,0.1)",
                        borderWidth: 1,
                        borderColor: username ? Colors.primary + "50" : "rgba(255,255,255,0.2)",
                        color: Colors.foreground,
                      }}
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={20}
                    />
                    <Text className="text-xs text-center mt-2" style={{ color: Colors.mutedForeground }}>
                      This will be your public mesh identity
                    </Text>
                  </View>
                )}
              </Animated.View>
            </View>
          </ScrollView>

          <View className="px-6 pb-12">
            <View className="flex-row justify-center gap-2 mb-6">
              {[0, 1, 2].map((i) => (
                <View
                  key={i}
                  className={cn("h-1 rounded-full", i === step ? "w-8" : "w-2")}
                  style={{
                    backgroundColor: i < step ? Colors.green : i === step ? Colors.primary : "rgba(255,255,255,0.2)",
                  }}
                />
              ))}
            </View>

            <Pressable
              onPress={nextStep}
              disabled={loading || (step === 2 && !username.trim())}
              className="w-full h-14 rounded-xl flex-row items-center justify-center"
              style={{
                backgroundColor: loading || (step === 2 && !username.trim()) ? Colors.muted : Colors.primary,
                shadowColor: Colors.primary,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: loading ? 0 : 0.4,
                shadowRadius: 15,
              }}
            >
              {loading ? (
                <Text className="text-lg font-bold" style={{ color: Colors.mutedForeground }}>
                  {step === 0 ? "Enabling..." : step === 1 ? "Preparing..." : "Saving..."}
                </Text>
              ) : (
                <>
                  <Text className="text-lg font-bold" style={{ color: Colors.primaryForeground }}>
                    {currentStep.action}
                  </Text>
                  <Ionicons
                    name={step < 2 ? "arrow-forward" : "checkmark"}
                    size={24}
                    color={Colors.primaryForeground}
                    style={{ marginLeft: 8 }}
                  />
                </>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </ImageBackground>
  );
}
