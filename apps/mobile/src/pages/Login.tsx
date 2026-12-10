import React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Action, ErrorBox, Field, Icon, c, s } from "../components/ui";
import { Logo } from "../components/Logo";
import { useLogin } from "../hooks/useLogin";

export function Login({ onLogin, notice }: { onLogin: (token: string) => Promise<void>; notice: string }) {
  const { width } = useWindowDimensions();
  const {
    email, setEmail, password, setPassword, signup, setSignup, name, setName, title, setTitle, team, setTeam, phone, setPhone, confirmPassword, setConfirmPassword, created, setCreated, busy, error, setError, submit,
  } = useLogin(onLogin);
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          alignItems: "center",
          padding: 26,
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: width > 900 ? 940 : 430,
            flexDirection: width > 900 ? "row" : "column",
            borderRadius: 26,
            overflow: "hidden",
            backgroundColor: c.white,
            borderWidth: 1,
            borderColor: c.line,
          }}
        >
          {width > 900 && (
            <View
              style={{
                flex: 1,
                backgroundColor: c.dark,
                padding: 40,
                justifyContent: "space-between",
                minHeight: 610,
              }}
            >
              <View style={{ gap: 25 }}>
                <Icon name="planet-outline" color="#A1CBB7" size={40} />
                <Text
                  style={{
                    color: c.white,
                    fontSize: 43,
                    lineHeight: 49,
                    fontWeight: "600",
                    letterSpacing: -1.5,
                  }}
                >
                  The signal.{"\n"}Not the noise.
                </Text>
                <Text style={{ color: "#CEE0D5", fontSize: 16, lineHeight: 26 }}>
                  A calm workspace for your projects, your people, and the work that matters.
                </Text>
              </View>
              <View style={{ gap: 18 }}>
                {[
                  ["layers-outline", "One clear picture of progress"],
                  ["git-network-outline", "Clarity at every level"],
                  ["shield-checkmark-outline", "Private by reporting branch"],
                ].map(([icon, text]) => (
                  <View key={text} style={s.row}>
                    <Icon name={icon as "layers-outline"} size={19} color="#A1CBB7" />
                    <Text style={{ color: "#E0EBE4", fontSize: 13 }}>{text}</Text>
                  </View>
                ))}
              </View>
              <Text style={{ color: "#9EBDAD", fontSize: 11, letterSpacing: 2 }}>
                NORTHSTAR / TEAM WORKSPACE
              </Text>
            </View>
          )}
          <View style={{ flex: 1, padding: width > 900 ? 38 : 26, gap: 22 }}>
            <Logo />
            <View style={{ gap: 8 }}>
              <Text accessibilityRole="header" style={[s.title, { marginTop: 16 }]}>
                {signup ? "Create your account." : "Welcome back."}
              </Text>
              <Text style={s.muted}>
                {signup
                  ? "Create an account to join your workspace."
                  : "A little focus goes a long way. Sign in to your workspace."}
              </Text>
            </View>
            {!!notice && (
              <Text accessibilityRole="alert" style={{ color: c.amber, lineHeight: 21 }}>
                {notice}
              </Text>
            )}
            {created && !signup && (
              <Text accessibilityRole="alert" style={{ color: c.green, lineHeight: 21 }}>
                Account created. Sign in with your email and password.
              </Text>
            )}
            {signup && (
              <Field label="Full name" value={name} onChange={setName} placeholder="Your name" />
            )}
            <Field
              label={signup ? "Email" : "Email or username"}
              value={email}
              onChange={setEmail}
              placeholder={signup ? "you@example.com" : "Username or email"}
              keyboardType="email-address"
            />
            {signup && (
              <>
                <Field label="Job title" value={title} onChange={setTitle} placeholder="Your job title" />
                <Field label="Team" value={team} onChange={setTeam} placeholder="Your team" />
                <Field
                  label="Phone number (optional)"
                  value={phone}
                  onChange={setPhone}
                  placeholder="+91 98765 43210"
                  keyboardType="phone-pad"
                  hint="Include your country code"
                  maxLength={32}
                />
              </>
            )}
            <Field
              label="Password"
              value={password}
              onChange={setPassword}
              placeholder={signup ? "At least 12 characters" : "Your password"}
              secure
            />
            {signup && (
              <>
                <Field label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} secure />
              </>
            )}
            {!!error && <ErrorBox message={error} />}
            <Action
              busy={busy}
              disabled={!email.trim() || !password || (signup && (!name.trim() || !title.trim() || !team.trim() || !confirmPassword))}
              onPress={() => {
                void submit();
              }}
            >
              {signup ? "Create account" : "Sign in to Orbit"}
            </Action>
            <Action secondary disabled={busy} onPress={() => {
              setSignup(!signup);
              setError("");
              setCreated(false);
              setPassword("");
              setConfirmPassword("");
            }}>
              {signup ? "Back to sign in" : "Create an account"}
            </Action>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
