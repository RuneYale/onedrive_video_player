/**
 * [INPUT]: depends on View, Text, Clipboard, openUrl, signal from nsh; depends on AppInfo from ../config/app; depends on LocaleCode, localizeAppError, t from ../i18n; depends on authStore, localeStore from ../stores/; depends on SGlyphName from ../theme/glyphs; depends on palette, SRadii, SHair from ../theme/smartisan; depends on DesktopTitleBar, SGlyph, SPrimaryButton, SSecondaryButton, SSegmentedControl, toastStore from ../components/
 * [OUTPUT]: exports LoginPage two-column Smartisan desktop Microsoft Device Code sign-in screen
 * [POS]: unauthenticated entry page in src/pages/, rendered by App.tsx when authStore.phase() is signedOut or signingIn
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Clipboard, Text, View, openUrl, signal } from "nsh";
import { AppInfo } from "../config/app";
import { type LocaleCode, localizeAppError, t } from "../i18n";
import { authStore } from "../stores/authStore";
import { localeStore } from "../stores/localeStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { DesktopTitleBar } from "../components/DesktopTitleBar";
import {
  SPrimaryButton,
  SSecondaryButton,
  SSegmentedControl,
  toastStore,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import type { SGlyphName } from "../theme/glyphs";

const LOCALE_OPTIONS: readonly { value: LocaleCode; label: string }[] = [
  { value: "zh-CN", label: "中文" },
  { value: "en", label: "English" },
];

function FeatureItem(props: { icon: SGlyphName; title: string; detail: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: SRadii.sm,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: palette().accentTint,
          marginTop: 1,
        }}
      >
        <SGlyph name={props.icon} size={15} color={palette().accent} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontSize: 13,
            fontWeight: "600",
            color: palette().title,
            userSelect: "none",
          }}
        >
          {props.title}
        </Text>
        <Text
          style={{
            fontSize: 12,
            lineHeight: 18,
            color: palette().subtitle,
            userSelect: "none",
          }}
        >
          {props.detail}
        </Text>
      </View>
    </View>
  );
}

export function LoginPage() {
  const requesting = signal(false);

  async function beginSignIn() {
    if (requesting()) return;
    requesting.set(true);
    try {
      await authStore.startSignIn();
    } finally {
      requesting.set(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await Clipboard.writeText(code);
      toastStore.show(t("login.toastCodeCopied"));
    } catch {
      toastStore.show(t("login.toastCopyFailed"));
    }
  }

  async function openVerificationPage(uri: string) {
    try {
      await openUrl(uri);
    } catch {
      toastStore.show(t("login.toastBrowserFailed"));
    }
  }

  async function copyAndOpen(code: string, uri: string) {
    try {
      await Clipboard.writeText(code);
      toastStore.show(t("login.toastCodeCopied"));
    } catch {
      // Proceed to open browser even if clipboard write fails
    }
    await openVerificationPage(uri);
  }

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: palette().page,
      }}
    >
      <DesktopTitleBar title={t("app.name")} />

      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 28,
        }}
      >
        {/* Two-column Smartisan Desktop Sign-in Card */}
        <View
          style={{
            width: 820,
            maxWidth: "100%",
            minHeight: 450,
            flexDirection: "row",
            backgroundColor: palette().card,
            borderRadius: SRadii.xl,
            borderWidth: SHair.base,
            borderColor: palette().border,
            boxShadow: palette().dialogShadow,
            overflow: "hidden",
          }}
        >
          {/* Left Brand Column */}
          <View
            style={{
              width: 332,
              padding: 32,
              backgroundColor: palette().pageStripe,
              borderRightWidth: SHair.base,
              borderRightColor: palette().border,
              justifyContent: "space-between",
              gap: 24,
            }}
          >
            <View style={{ gap: 24 }}>
              {/* App Emblem */}
              <View style={{ gap: 12 }}>
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: SRadii.xl,
                    backgroundColor: palette().accent,
                    backgroundImage: palette().primaryGradient,
                    borderWidth: SHair.base,
                    borderColor: palette().accentBorder,
                    boxShadow: palette().buttonShadow,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <SGlyph name="film" size={24} color="#FFFFFF" />
                </View>
                <View style={{ gap: 4 }}>
                  <Text
                    style={{
                      fontSize: 20,
                      fontWeight: "700",
                      letterSpacing: -0.3,
                      color: palette().title,
                      userSelect: "none",
                    }}
                  >
                    {t("app.name")}
                  </Text>
                  <Text
                    style={{
                      fontSize: 13,
                      lineHeight: 19,
                      color: palette().subtitle,
                      userSelect: "none",
                    }}
                  >
                    {t("login.tagline")}
                  </Text>
                </View>
              </View>

              {/* Feature Highlights */}
              <View style={{ gap: 16 }}>
                <FeatureItem
                  icon="cloud"
                  title={t("login.featureStreamTitle")}
                  detail={t("login.featureStreamDetail")}
                />
                <FeatureItem
                  icon="hd"
                  title={t("login.featureMpvTitle")}
                  detail={t("login.featureMpvDetail")}
                />
                <FeatureItem
                  icon="history"
                  title={t("login.featureResumeTitle")}
                  detail={t("login.featureResumeDetail")}
                />
              </View>
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text
                style={{
                  fontSize: 11.5,
                  color: palette().subtitleOther,
                  fontVariant: ["tabular-nums"],
                  userSelect: "none",
                }}
              >
                {`v${AppInfo.version} · ${AppInfo.engine}`}
              </Text>
              <SSegmentedControl
                compact
                options={LOCALE_OPTIONS}
                value={localeStore.locale()}
                onChange={(code) => void localeStore.setLocale(code)}
              />
            </View>
          </View>

          {/* Right Authentication Flow Column */}
          <View
            style={{
              flex: 1,
              padding: 36,
              justifyContent: "center",
              gap: 20,
            }}
          >
            <If
              when={authStore.deviceCode()}
              else={
                <View style={{ gap: 20 }}>
                  <View style={{ gap: 8 }}>
                    <Text
                      style={{
                        fontSize: 21,
                        fontWeight: "600",
                        letterSpacing: -0.2,
                        color: palette().title,
                        userSelect: "none",
                      }}
                    >
                      {t("login.signInWithMicrosoft")}
                    </Text>
                    <Text
                      style={{
                        fontSize: 13.5,
                        lineHeight: 21,
                        color: palette().subtitle,
                        userSelect: "none",
                      }}
                    >
                      {t("login.signInDesc")}
                    </Text>
                  </View>

                  <If when={authStore.error()}>
                    {(err) => (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "flex-start",
                          gap: 10,
                          padding: 12,
                          borderRadius: SRadii.md,
                          backgroundColor: palette().redTint,
                          borderWidth: SHair.base,
                          borderColor: palette().red,
                        }}
                      >
                        <SGlyph name="warningCircle" size={16} color={palette().red} />
                        <Text
                          style={{
                            flex: 1,
                            fontSize: 12.5,
                            lineHeight: 18,
                            color: palette().red,
                          }}
                        >
                          {localizeAppError(err())}
                        </Text>
                      </View>
                    )}
                  </If>

                  <View style={{ gap: 12, marginTop: 4 }}>
                    <SPrimaryButton
                      label={
                        requesting() && !authStore.deviceCode()
                          ? t("login.requestingCode")
                          : authStore.error()
                            ? t("login.tryAgainWithMicrosoft")
                            : t("login.signInWithMicrosoft")
                      }
                      icon="user"
                      loading={requesting() && !authStore.deviceCode()}
                      fullWidth
                      onPress={() => void beginSignIn()}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        color: palette().subtitleOther,
                        textAlign: "center",
                        userSelect: "none",
                      }}
                    >
                      {t("login.readOnlyHint")}
                    </Text>
                  </View>
                </View>
              }
            >
              {(dc) => (
                <View style={{ gap: 18 }}>
                  <View style={{ gap: 6 }}>
                    <Text
                      style={{
                        fontSize: 20,
                        fontWeight: "600",
                        letterSpacing: -0.2,
                        color: palette().title,
                        userSelect: "none",
                      }}
                    >
                      {t("login.completeInBrowser")}
                    </Text>
                    <Text
                      style={{
                        fontSize: 13,
                        lineHeight: 20,
                        color: palette().subtitle,
                        userSelect: "none",
                      }}
                    >
                      {t("login.completeInBrowserDesc")}
                    </Text>
                  </View>

                  {/* Device Code Display Box */}
                  <View
                    style={{
                      paddingVertical: 20,
                      paddingHorizontal: 18,
                      borderRadius: SRadii.lg,
                      backgroundColor: palette().page,
                      borderWidth: SHair.base,
                      borderColor: palette().borderStrong,
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        letterSpacing: 0.8,
                        textTransform: "uppercase",
                        color: palette().subtitle,
                        userSelect: "none",
                      }}
                    >
                      {t("login.verificationCode")}
                    </Text>
                    <Text
                      style={{
                        fontSize: 30,
                        fontWeight: "700",
                        letterSpacing: 5,
                        color: palette().title,
                        fontVariant: ["tabular-nums"],
                        userSelect: "text",
                      }}
                    >
                      {dc().userCode}
                    </Text>
                    <View
                      onPress={() => void openVerificationPage(dc().verificationUri)}
                      style={{ cursor: "pointer" }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          color: palette().accentText,
                          textDecorationLine: "underline",
                        }}
                      >
                        {dc().verificationUri}
                      </Text>
                    </View>
                  </View>

                  {/* Copy + Open Browser Buttons */}
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <SSecondaryButton
                      label={t("login.copyCode")}
                      icon="copy"
                      style={{ flex: 0.9 }}
                      onPress={() => void copyCode(dc().userCode)}
                    />
                    <SPrimaryButton
                      label={t("login.copyAndOpen")}
                      icon="openExternal"
                      style={{ flex: 1.5 }}
                      onPress={() =>
                        void copyAndOpen(dc().userCode, dc().verificationUri)
                      }
                    />
                  </View>

                  {/* Polling Indicator + Cancel */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingTop: 6,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <SGlyph name="loading" size={14} color={palette().accent} spin />
                      <Text
                        style={{
                          fontSize: 12.5,
                          color: palette().subtitle,
                          userSelect: "none",
                        }}
                      >
                        {t("login.waitingConfirm")}
                      </Text>
                    </View>
                    <SSecondaryButton
                      label={t("common.cancel")}
                      compact
                      onPress={() => authStore.cancelSignIn()}
                    />
                  </View>
                </View>
              )}
            </If>
          </View>
        </View>
      </View>
    </View>
  );
}
