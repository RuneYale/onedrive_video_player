/**
 * [INPUT]: depends on View, Text, Scroll, signal, effect from nsh; depends on Dialog from nsh/base; depends on localizeAppError, t from ../i18n; depends on DriveItem from ../models/drive; depends on driveStore from ../stores/driveStore; depends on palette, SRadii, SHair from ../theme/smartisan; depends on SGlyph and SControls
 * [OUTPUT]: exports FolderPickerModal OneDrive root folder selection dialog
 * [POS]: library folder picker modal in src/components/, opened by DesktopShell, BrowserPage, and SettingsPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, effect, signal } from "nsh";
import { Dialog } from "nsh/base";
import { localizeAppError, t } from "../i18n";
import type { DriveItem } from "../models/drive";
import { driveStore } from "../stores/driveStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { SIconButton, SPrimaryButton, SSecondaryButton, SStateView } from "./SControls";
import { SGlyph } from "./SGlyph";

interface Crumb {
  id: string;
  name: string;
}

export interface FolderPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (id: string, name: string) => void;
  currentRootId?: string | null;
}

export function FolderPickerModal(props: FolderPickerModalProps) {
  const path = signal<Crumb[]>([{ id: "root", name: "OneDrive" }]);
  const folders = signal<DriveItem[]>([]);
  const selectedItem = signal<DriveItem | null>(null);
  const loading = signal(false);
  const error = signal<unknown>(null);

  const crumbLabel = (c: Crumb) =>
    c.id === "root" ? t("common.oneDrive") : c.name;

  let loadSeq = 0;

  async function loadFolder(folderId: string) {
    const seq = ++loadSeq;
    loading.set(true);
    error.set(null);
    selectedItem.set(null);
    try {
      const items = await driveStore.listFolderOnce(folderId);
      if (seq !== loadSeq) return;
      const onlyFolders = items
        .filter((item) => item.isFolder)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
      folders.set(onlyFolders);
    } catch (err) {
      if (seq !== loadSeq) return;
      error.set(err);
      folders.set([]);
    } finally {
      if (seq === loadSeq) loading.set(false);
    }
  }

  let wasOpen = false;
  effect(() => {
    const isOpen = props.open;
    if (isOpen && !wasOpen) {
      wasOpen = true;
      void Promise.resolve().then(() => {
        if (!props.open) return;
        path.set([{ id: "root", name: "OneDrive" }]);
        void loadFolder("root");
      });
    } else if (!isOpen) {
      wasOpen = false;
    }
  });

  const currentCrumb = () => {
    const list = path();
    return list[list.length - 1] ?? { id: "root", name: "OneDrive" };
  };

  function enterFolder(item: DriveItem) {
    path.set([...path(), { id: item.id, name: item.name }]);
    void loadFolder(item.id);
  }

  function jumpTo(index: number) {
    if (index === path().length - 1) return;
    const next = path().slice(0, index + 1);
    if (next.length === 0) return;
    path.set(next);
    void loadFolder(next[next.length - 1].id);
  }

  function goUp() {
    if (path().length <= 1) return;
    jumpTo(path().length - 2);
  }

  function confirmCurrent() {
    const picked = selectedItem();
    if (picked) {
      props.onSelect(picked.id, picked.name);
    } else {
      const cur = currentCrumb();
      props.onSelect(cur.id, cur.name);
    }
    props.onClose();
  }

  const targetName = () => {
    const picked = selectedItem();
    return picked ? picked.name : crumbLabel(currentCrumb());
  };

  return (
    <Dialog
      open={props.open}
      animation="fade"
      closeOnEscape
      closeOnBackdropPress
      accessibilityLabel={t("folderPicker.accessibilityLabel")}
      onOpenChange={(e) => {
        if (!e.open) props.onClose();
      }}
      backdropStyle={{
        backgroundColor: palette().scrim,
      }}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <View
        style={{
          width: 560,
          maxWidth: "100%",
          height: 500,
          maxHeight: "86%",
          backgroundColor: palette().card,
          borderRadius: SRadii.xl,
          borderWidth: SHair.base,
          borderColor: palette().border,
          boxShadow: palette().dialogShadow,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 18,
            paddingVertical: 14,
            backgroundColor: palette().dialogHeader,
            borderBottomWidth: SHair.base,
            borderBottomColor: palette().border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: SRadii.sm,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: palette().accentTint,
              }}
            >
              <SGlyph name="folder" size={15} color={palette().accent} />
            </View>
            <View style={{ gap: 1 }}>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: "600",
                  color: palette().title,
                  userSelect: "none",
                }}
              >
                {t("folderPicker.title")}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: palette().subtitle,
                  userSelect: "none",
                }}
              >
                {t("folderPicker.subtitle")}
              </Text>
            </View>
          </View>
          <SIconButton
            icon="close"
            label={t("common.close")}
            onPress={props.onClose}
          />
        </View>

        {/* Breadcrumb Toolbar */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 10,
            backgroundColor: palette().page,
            borderBottomWidth: SHair.base,
            borderBottomColor: palette().border,
          }}
        >
          <SIconButton
            icon="arrowLeft"
            label={t("folderPicker.goUp")}
            size={28}
            disabled={path().length <= 1}
            onPress={goUp}
          />
          <Scroll
            horizontal
            scrollbar={false}
            style={{ flex: 1 }}
            contentStyle={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Each of={path()} key={(c) => c.id}>
              {(crumb, idx) => {
                const isLast = () => idx() === path().length - 1;
                return (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <If when={idx() > 0}>
                      <SGlyph name="caretRight" size={11} color={palette().chevron} />
                    </If>
                    <View
                      role={isLast() ? undefined : "button"}
                      accessibilityLabel={isLast() ? undefined : crumbLabel(crumb())}
                      onPress={isLast() ? undefined : () => jumpTo(idx())}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: SRadii.xs,
                        backgroundColor: isLast() ? palette().card : "transparent",
                        borderWidth: isLast() ? SHair.thin : 0,
                        borderColor: isLast() ? palette().border : "transparent",
                        cursor: isLast() ? "default" : "pointer",
                      }}
                      hoverStyle={isLast() ? undefined : { backgroundColor: palette().cardHover }}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: isLast() ? "600" : "500",
                          color: isLast() ? palette().title : palette().subtitle,
                          userSelect: "none",
                        }}
                      >
                        {crumbLabel(crumb())}
                      </Text>
                    </View>
                  </View>
                );
              }}
            </Each>
          </Scroll>
          <SIconButton
            icon="refresh"
            label={t("browser.refreshFolder")}
            size={28}
            spin={loading()}
            onPress={() => void loadFolder(currentCrumb().id)}
          />
        </View>

        {/* Folder List Body */}
        <View style={{ flex: 1, backgroundColor: palette().card }}>
          <If
            when={loading()}
            else={
              <If
                when={error()}
                else={
                  <If
                    when={folders().length > 0}
                    else={
                      <SStateView
                        kind="empty"
                        icon="folder"
                        title={t("folderPicker.emptyNoSubfoldersTitle")}
                        message={t("folderPicker.emptyNoSubfoldersMessage", {
                          name: crumbLabel(currentCrumb()),
                        })}
                      />
                    }
                  >
                    <Scroll
                      style={{ flex: 1 }}
                      contentStyle={{ paddingVertical: 6 }}
                    >
                      <Each of={folders()} key={(item) => item.id}>
                        {(item) => {
                          const isSelected = () =>
                            selectedItem()?.id === item().id;
                          const isSelectedRoot = () =>
                            props.currentRootId === item().id;
                          return (
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 8,
                                paddingHorizontal: 16,
                                paddingVertical: 8,
                                backgroundColor: isSelected()
                                  ? palette().accentTint
                                  : "transparent",
                                borderBottomWidth: SHair.thin,
                                borderBottomColor: palette().divider,
                              }}
                              hoverStyle={{
                                backgroundColor: isSelected()
                                  ? palette().accentTintStrong
                                  : palette().cardHover,
                              }}
                            >
                              <View
                                role="button"
                                accessibilityLabel={item().name}
                                onPress={(e) => {
                                  if (e.clickCount >= 2) {
                                    enterFolder(item());
                                    return;
                                  }
                                  selectedItem.set(isSelected() ? null : item());
                                }}
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 12,
                                  paddingVertical: 3,
                                  cursor: "pointer",
                                }}
                              >
                                <View
                                  style={{
                                    width: 32,
                                    height: 32,
                                    borderRadius: SRadii.sm,
                                    alignItems: "center",
                                    justifyContent: "center",
                                    backgroundColor: isSelected()
                                      ? palette().accentTintStrong
                                      : palette().accentTint,
                                  }}
                                >
                                  <SGlyph name="folder" size={16} color={palette().accent} />
                                </View>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text
                                    style={{
                                      fontSize: 13.5,
                                      fontWeight: isSelected() ? "600" : "500",
                                      color: isSelected()
                                        ? palette().accentText
                                        : palette().title,
                                      numberOfLines: 1,
                                      textOverflow: "ellipsis",
                                      userSelect: "none",
                                    }}
                                  >
                                    {item().name}
                                  </Text>
                                  <If when={isSelectedRoot()}>
                                    <Text
                                      style={{
                                        fontSize: 11.5,
                                        color: palette().accentText,
                                        userSelect: "none",
                                      }}
                                    >
                                      {t("folderPicker.currentLibraryRoot")}
                                    </Text>
                                  </If>
                                </View>
                                <If when={isSelected()}>
                                  <SGlyph name="check" size={14} color={palette().accent} />
                                </If>
                              </View>
                              <View
                                role="button"
                                accessibilityLabel={t("folderPicker.openFolder")}
                                onPress={() => enterFolder(item())}
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: SRadii.xs,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  cursor: "pointer",
                                }}
                                hoverStyle={{ backgroundColor: palette().cardPressed }}
                              >
                                <SGlyph name="caretRight" size={12} color={palette().chevron} />
                              </View>
                            </View>
                          );
                        }}
                      </Each>
                    </Scroll>
                  </If>
                }
              >
                {(err) => (
                  <SStateView
                    kind="error"
                    title={t("folderPicker.errorLoadTitle")}
                    message={localizeAppError(err())}
                    actionLabel={t("common.retry")}
                    onAction={() => void loadFolder(currentCrumb().id)}
                  />
                )}
              </If>
            }
          >
            <SStateView kind="loading" title={t("folderPicker.loadingFolders")} />
          </If>
        </View>

        {/* Footer Actions */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 18,
            paddingVertical: 12,
            backgroundColor: palette().dialogHeader,
            borderTopWidth: SHair.base,
            borderTopColor: palette().border,
            gap: 12,
          }}
        >
          <Text
            style={{
              flex: 1,
              fontSize: 12,
              color: palette().subtitle,
              numberOfLines: 1,
              textOverflow: "ellipsis",
              userSelect: "none",
            }}
          >
            {t("folderPicker.location", { name: crumbLabel(currentCrumb()) })}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <SSecondaryButton
              label={t("common.cancel")}
              compact
              onPress={props.onClose}
            />
            <SPrimaryButton
              label={t("folderPicker.useFolderName", { name: targetName() })}
              icon="check"
              compact
              onPress={confirmCurrent}
            />
          </View>
        </View>
      </View>
    </Dialog>
  );
}
