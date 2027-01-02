/**
 * [INPUT]: depends on View, Text, Scroll, Clipboard, openUrl, effect, signal from nsh; depends on Haptics from nsh/mobile; depends on Alert, Button, LoadingButton, Spinner from ely/shadcn; depends on LocaleCode, localizeAppError, t from ../i18n; depends on authStore, localeStore from ../stores/; depends on uiColors from ../theme/shadcn; depends on safeBottomInset, safeTopInset from ../utils/platform; depends on SGlyph, toastStore from ../components/
 * [OUTPUT]: exports MobileLoginPage ELY NSH Shadcn phone sign-in screen with auto-copy + one-tap browser launch
 * [POS]: unauthenticated mobile entry page in src/pages/, rendered by App.tsx on Android/iOS
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Clipboard, Scroll, Text, View, effect, openUrl, signal } from "nsh";
import { Haptics } from "nsh/mobile";
import { Alert, Button, LoadingButton, Spinner } from "ely/shadcn";
import { type LocaleCode, localizeAppError, t } from "../i18n";
import { authStore } from "../stores/authStore";
import { localeStore } from "../stores/localeStore";
import { uiColors } from "../theme/shadcn";
import { safeBottomInset, safeTopInset } from "../utils/platform";
import { toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";

export function MobileLoginPage() {
  const requesting = signal(false);
  let lastAutoCopiedCode = "";

  effect(() => {
    const dc = authStore.deviceCode();
    if (dc && dc.userCode && dc.userCode !== lastAutoCopiedCode) {
      lastAutoCopiedCode = dc.userCode;
      void Clipboard.writeText(dc.userCode)
        .then(() => {
          toastStore.show(t("login.toastCodeCopied"));
        })
        .catch(() => {});
    } else if (!dc) {
      lastAutoCopiedCode = "";
    }
  });

  async function beginSignIn() {
    if (requesting()) return;
    Haptics.selection();
    requesting.set(true);
    try {
      await authStore.startSignIn();
    } finally {
      requesting.set(false);
    }
  }

  async function copyAndOpenBrowser(code: string, uri: string) {
    Haptics.impact("light");
    try {
      await Clipboard.writeText(code);
    } catch {
      // Proceed to open browser even if clipboard write fails.
    }
    try {
      const res = await openUrl(uri);
      if (!res.opened) {
        toastStore.show(t("login.toastCodeCopied"));
      }
    } catch {
      toastStore.show(t("login.toastCodeCopied"));
    }
  }

  function toggleLocale() {
    Haptics.selection();
    const next: LocaleCode = localeStore.locale() === "zh-CN" ? "en" : "zh-CN";
    void localeStore.setLocale(next);
  }

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: uiColors().background,
        paddingTop: safeTopInset(),
        paddingBottom: safeBottomInset(),
      }}
    >
      {/* Top Bar */}
      <View
        style={{
          height: 52,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
        }}
      >
        <Button
          label={localeStore.locale() === "zh-CN" ? "English" : "中文"}
          variant="ghost"
          size="small"
          onPress={toggleLocale}
        />
      </View>

      <Scroll style={{ flex: 1, width: "100%" }}>
        <View
          style={{
            flexGrow: 1,
            paddingHorizontal: 22,
            paddingTop: 20,
            paddingBottom: 28,
            justifyContent: "space-between",
            gap: 28,
          }}
        >
          {/* Hero */}
          <View style={{ alignItems: "center", gap: 14, paddingTop: 12 }}>
            <View
              style={{
                width: 68,
                height: 68,
                borderRadius: 20,
                backgroundColor: uiColors().primary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <SGlyph
                name="film"
                size={32}
                color={uiColors().primaryForeground}
              />
            </View>

            <Text
              style={{
                fontSize: 24,
                fontWeight: "700",
                color: uiColors().foreground,
                textAlign: "center",
                userSelect: "none",
              }}
            >
              {t("app.name")}
            </Text>

            <Text
              style={{
                fontSize: 14,
                lineHeight: 21,
                color: uiColors().mutedForeground,
                textAlign: "center",
                maxWidth: 300,
                userSelect: "none",
              }}
            >
              {t("login.signInDesc")}
            </Text>
          </View>

          {/* Action / Verification Card */}
          <View style={{ width: "100%", gap: 14 }}>
            <If when={authStore.error()}>
              {(err) => (
                <Alert
                  title={localizeAppError(err())}
                  variant="destructive"
                />
              )}
            </If>

            <If
              when={authStore.deviceCode()}
              else={
                <View style={{ gap: 12 }}>
                  <LoadingButton
                    label={
                      requesting()
                        ? t("login.requestingCode")
                        : t("login.signInWithMicrosoft")
                    }
                    icon="user"
                    loading={requesting()}
                    variant="default"
                    size="large"
                    onPress={() => void beginSignIn()}
                    style={{ width: "100%" }}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      lineHeight: 18,
                      color: uiColors().mutedForeground,
                      textAlign: "center",
                      userSelect: "none",
                    }}
                  >
                    {t("login.completeInBrowserDesc")}
                  </Text>
                </View>
              }
            >
              {(dc) => (
                <View
                  style={{
                    borderRadius: 12,
                    backgroundColor: uiColors().card,
                    borderWidth: 1,
                    borderColor: uiColors().border,
                    padding: 20,
                    gap: 16,
                  }}
                >
                  {/* Tap-to-copy Code Box */}
                  <View
                    onPress={() => {
                      Haptics.selection();
                      void Clipboard.writeText(dc().userCode)
                        .then(() => toastStore.show(t("login.toastCodeCopied")))
                        .catch(() => {});
                    }}
                    style={{
                      paddingVertical: 18,
                      paddingHorizontal: 14,
                      borderRadius: 10,
                      backgroundColor: uiColors().muted,
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        letterSpacing: 0.8,
                        textTransform: "uppercase",
                        color: uiColors().mutedForeground,
                        userSelect: "none",
                      }}
                    >
                      {t("login.verificationCode")}
                    </Text>
                    <Text
                      style={{
                        fontSize: 32,
                        fontWeight: "700",
                        letterSpacing: 6,
                        color: uiColors().foreground,
                        fontVariant: ["tabular-nums"],
                        userSelect: "text",
                      }}
                    >
                      {dc().userCode}
                    </Text>
                  </View>

                  <Text
                    style={{
                      fontSize: 13,
                      lineHeight: 19,
                      color: uiColors().mutedForeground,
                      textAlign: "center",
                      userSelect: "none",
                    }}
                  >
                    {t("login.autoCopiedHint")}
                  </Text>

                  <Button
                    label={t("login.openBrowserAndSignIn")}
                    icon="arrowUpRight"
                    variant="default"
                    size="large"
                    onPress={() =>
                      void copyAndOpenBrowser(
                        dc().userCode,
                        dc().verificationUri,
                      )
                    }
                    style={{ width: "100%" }}
                  />

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingTop: 2,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Spinner label={t("login.waitingConfirm")} size="small" />
                      <Text
                        style={{
                          fontSize: 12.5,
                          color: uiColors().mutedForeground,
                          userSelect: "none",
                        }}
                      >
                        {t("login.waitingConfirm")}
                      </Text>
                    </View>

                    <Button
                      label={t("common.cancel")}
                      variant="ghost"
                      size="small"
                      onPress={() => {
                        Haptics.selection();
                        authStore.cancelSignIn();
                      }}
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
