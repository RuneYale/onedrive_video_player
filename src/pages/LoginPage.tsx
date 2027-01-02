/**
 * [INPUT]: depends on View, Text, Clipboard, signal from nsh; depends on AppInfo from ../config/app; depends on LocaleCode, localizeAppError, t from ../i18n; depends on authStore, localeStore from ../stores/; depends on SGlyphName from ../theme/glyphs; depends on palette, SRadii, SHair from ../theme/smartisan; depends on DesktopTitleBar, SGlyph, SPrimaryButton, SSecondaryButton, SSegmentedControl, toastStore from ../components/
 * [OUTPUT]: exports LoginPage two-column Smartisan desktop Microsoft Device Code sign-in screen
 * [POS]: unauthenticated entry page in src/pages/, rendered by App.tsx when authStore.phase() is signedOut or signingIn
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Clipboard, Scroll, Text, View, signal } from "nsh";
import { Alert, AlertTitle, Spinner } from "nsh-ui";
import { AppInfo } from "../config/app";
import { type LocaleCode, localizeAppError, t } from "../i18n";
import { authStore } from "../stores/authStore";
import { localeStore } from "../stores/localeStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { isCompactLayout, safeBottomInset, safeTopInset } from "../utils/platform";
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

  async function copyUrl(uri: string) {
    try {
      await Clipboard.writeText(uri);
      toastStore.show(t("login.toastUrlCopied"));
    } catch {
      toastStore.show(t("login.toastCopyFailed"));
    }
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

      <Scroll
        style={{ flex: 1, width: "100%" }}
        contentStyle={{
          flexGrow: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingTop: isCompactLayout() ? Math.max(20, safeTopInset() + 12) : 28,
          paddingBottom: isCompactLayout() ? Math.max(24, safeBottomInset() + 12) : 28,
          paddingLeft: isCompactLayout() ? 16 : 28,
          paddingRight: isCompactLayout() ? 16 : 28,
        }}
      >
        {/* Adaptive Smartisan Sign-in Card (two-column on desktop, stacked on mobile) */}
        <View
          style={{
            width: isCompactLayout() ? "100%" : 820,
            maxWidth: "100%",
            minHeight: isCompactLayout() ? undefined : 450,
            flexDirection: isCompactLayout() ? "column" : "row",
            backgroundColor: palette().card,
            borderRadius: SRadii.xl,
            borderWidth: SHair.base,
            borderColor: palette().border,
            boxShadow: palette().dialogShadow,
            overflow: "hidden",
          }}
        >
          {/* Brand Column / Top Header */}
          <View
            style={{
              width: isCompactLayout() ? "100%" : 332,
              padding: isCompactLayout() ? 22 : 32,
              backgroundColor: palette().pageStripe,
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
                      <Alert variant="destructive">
                        <AlertTitle>{localizeAppError(err())}</AlertTitle>
                      </Alert>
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
                    <Text
                      style={{
                        fontSize: 12,
                        color: palette().subtitle,
                        userSelect: "text",
                      }}
                    >
                      {dc().verificationUri}
                    </Text>
                  </View>

                  {/* Copy Code + Copy Verification URL Buttons */}
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <SPrimaryButton
                      label={t("login.copyCode")}
                      icon="copy"
                      style={{ flex: 1 }}
                      onPress={() => void copyCode(dc().userCode)}
                    />
                    <SSecondaryButton
                      label={t("login.copyUrl")}
                      icon="link"
                      style={{ flex: 1 }}
                      onPress={() => void copyUrl(dc().verificationUri)}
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
                      <Spinner accessibilityLabel={t("login.waitingConfirm")} size="sm" />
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
      </Scroll>
    </View>
  );
}
