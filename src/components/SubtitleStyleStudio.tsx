/**
 * [INPUT]: depends on View, Text, Scroll from nsh; depends on Dialog, Slider, Switch from nsh/base; depends on t from ../i18n; depends on SubtitleStyle, SUBTITLE_COLOR_PRESETS from ../models/subtitle; depends on subtitleStyleStore from ../stores/subtitleStyleStore; depends on palette, PLAYER_SURFACE, SRadii, SSpace, SType, SHair from ../theme/smartisan; depends on SGlyph and SControls
 * [OUTPUT]: exports SubtitleStyleStudio embeddable live editor and SubtitleStyleDialog player modal
 * [POS]: real-time subtitle appearance studio in src/components/, rendered in SettingsPage (Subtitles tab) and popped as modal in PlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View } from "nsh";
import type { TextShadowLayer } from "nsh";
import { Dialog, Slider, Switch } from "nsh/base";
import { t } from "../i18n";
import { SUBTITLE_COLOR_PRESETS } from "../models/subtitle";
import type { SubtitleStyle } from "../models/subtitle";
import { subtitleStyleStore } from "../stores/subtitleStyleStore";
import {
  PLAYER_SURFACE,
  SHair,
  SRadii,
  SSpace,
  SType,
  palette,
} from "../theme/smartisan";
import {
  SCardSection,
  SIconButton,
  SSecondaryButton,
  SSegmentedControl,
  toastStore,
} from "./SControls";
import { SGlyph } from "./SGlyph";

const getWeightOptions = () =>
  [
    { value: 400, label: t("subtitleStudio.weightRegular") },
    { value: 500, label: t("subtitleStudio.weightMedium") },
    { value: 600, label: t("subtitleStudio.weightSemi") },
    { value: 700, label: t("subtitleStudio.weightBold") },
  ] as const;

function normalizeColorKey(color: string): string {
  return color.trim().toUpperCase();
}

function argbHexToCss(hex: string): string {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 8) {
    const a = Number.parseInt(clean.slice(0, 2), 16) / 255;
    const r = Number.parseInt(clean.slice(2, 4), 16);
    const g = Number.parseInt(clean.slice(4, 6), 16);
    const b = Number.parseInt(clean.slice(6, 8), 16);
    if ([a, r, g, b].every(Number.isFinite)) {
      return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
    }
  }
  if (clean.length === 6) return `#${clean}`;
  return hex;
}

function isFullyTransparentArgb(hex: string): boolean {
  const clean = hex.trim().replace(/^#/, "");
  return clean.length === 8 && clean.slice(0, 2) === "00";
}

function isLightArgb(hex: string): boolean {
  const clean = hex.trim().replace(/^#/, "");
  const rgb = clean.length === 8 ? clean.slice(2) : clean;
  if (rgb.length !== 6) return false;
  const r = Number.parseInt(rgb.slice(0, 2), 16);
  const g = Number.parseInt(rgb.slice(2, 4), 16);
  const b = Number.parseInt(rgb.slice(4, 6), 16);
  if (![r, g, b].every(Number.isFinite)) return false;
  return r * 0.299 + g * 0.587 + b * 0.114 > 165;
}

function buildOutlineShadows(style: SubtitleStyle): TextShadowLayer[] | undefined {
  if (!style.outlineEnabled) return undefined;
  const w = Math.max(0.5, Math.min(6, style.outlineWidth));
  const outlineCss = argbHexToCss(style.outlineColor);
  const offsets: readonly [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
  ];
  return offsets.map(([dx, dy]) => ({
    x: dx * w,
    y: dy * w,
    blur: 0,
    color: outlineCss,
  }));
}

function formatVerticalPositionLabel(pos: number): string {
  const rounded = Math.round(pos);
  if (rounded <= 0) return `${t("subtitleStudio.posTop")} · 0%`;
  if (rounded === 50) return `${t("subtitleStudio.posCenter")} · 50%`;
  if (rounded >= 100) return `${t("subtitleStudio.posBottom")} · 100%`;
  return `${rounded}%`;
}

function SubtitlePreviewStage(props: { showReset?: boolean }) {
  const style = () => subtitleStyleStore.style();
  // Scale preview font slightly so large 48-64px settings stay proportional inside the 16:9 card.
  const previewFontSize = () => Math.min(Math.round(style().fontSize * 0.72), 34);

  return (
    <View style={{ gap: SSpace.sm }}>
      <View
        style={{
          width: "100%",
          aspectRatio: "16 / 9",
          borderRadius: SRadii.lg,
          backgroundColor: PLAYER_SURFACE,
          backgroundImage:
            "radial-gradient(circle at 50% 38%, rgba(91,135,235,0.14) 0%, rgba(11,11,15,0) 68%)",
          borderWidth: SHair.thin,
          borderColor: palette().border,
          boxShadow: palette().cardShadow,
          overflow: "hidden",
          position: "relative",
          alignItems: "center",
          paddingHorizontal: SSpace.md,
          paddingVertical: SSpace.sm,
        }}
      >
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: "rgba(255, 255, 255, 0.04)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SGlyph name="film" size={22} color="rgba(255, 255, 255, 0.14)" />
          </View>
        </View>

        <View
          style={{
            flexGrow: style().verticalPosition,
            flexShrink: 1,
            flexBasis: 0,
          }}
        />

        <View
          style={{
            paddingHorizontal: style().showBackground ? 10 : 0,
            paddingVertical: style().showBackground ? 4 : 0,
            borderRadius: SRadii.xs,
            backgroundColor: style().showBackground
              ? argbHexToCss(style().backgroundColor)
              : "transparent",
            maxWidth: "96%",
          }}
        >
          <Text
            style={{
              fontSize: previewFontSize(),
              fontWeight: style().fontWeight,
              lineHeight: Math.round(previewFontSize() * style().lineHeight),
              color: argbHexToCss(style().color),
              textAlign: "center",
              textShadow: buildOutlineShadows(style()),
              numberOfLines: 3,
              textOverflow: "ellipsis",
              userSelect: "none",
            }}
          >
            {t("subtitleStudio.previewSample")}
          </Text>
        </View>

        <View
          style={{
            flexGrow: 100 - style().verticalPosition,
            flexShrink: 1,
            flexBasis: 0,
          }}
        />
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: SSpace.sm,
        }}
      >
        <Text
          style={{
            flex: 1,
            fontSize: SType.caption,
            lineHeight: 18,
            color: palette().subtitle,
            userSelect: "none",
          }}
        >
          {t("subtitleStudio.previewHint")}
        </Text>
        <If when={props.showReset}>
          <SSecondaryButton
            label={t("subtitleStudio.resetDefaults")}
            icon="undo"
            compact
            onPress={() => {
              void subtitleStyleStore.reset();
              toastStore.show(t("subtitleStudio.toastReset"));
            }}
          />
        </If>
      </View>
    </View>
  );
}

function SliderRow(props: {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  divider?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <View
      style={{
        paddingHorizontal: SSpace.md,
        paddingVertical: SSpace.sm,
        gap: SSpace.xxs,
        borderBottomWidth: props.divider ? SHair.thin : 0,
        borderBottomColor: palette().divider,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text
          style={{
            fontSize: SType.body,
            fontWeight: "500",
            color: palette().title,
            userSelect: "none",
          }}
        >
          {props.label}
        </Text>
        <Text
          style={{
            fontSize: SType.caption,
            fontWeight: "500",
            color: palette().subtitle,
            fontVariant: ["tabular-nums"],
            userSelect: "none",
          }}
        >
          {props.valueText}
        </Text>
      </View>

      <Slider
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        accessibilityLabel={props.label}
        onChange={(e) => {
          const val = Array.isArray(e.value) ? e.value[0] : e.value;
          props.onChange(val);
        }}
        trackStyle={{
          height: 22,
          justifyContent: "center",
          cursor: "pointer",
        }}
        indicatorStyle={{
          height: 4,
          borderRadius: 2,
          backgroundColor: palette().groove,
          borderWidth: 0.5,
          borderColor: palette().border,
        }}
        rangeStyle={{
          height: 4,
          borderRadius: 2,
          backgroundColor: palette().accent,
        }}
        thumbStyle={{
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: "#FFFFFF",
          borderWidth: 1.5,
          borderColor: palette().accent,
          boxShadow: "0 1px 4px rgba(0, 0, 0, 0.22)",
        }}
      />
    </View>
  );
}

function SwitchRow(props: {
  label: string;
  checked: boolean;
  divider?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: SSpace.md,
        paddingVertical: SSpace.sm,
        borderBottomWidth: props.divider ? SHair.thin : 0,
        borderBottomColor: palette().divider,
      }}
    >
      <Text
        style={{
          fontSize: SType.body,
          fontWeight: "500",
          color: palette().title,
          userSelect: "none",
        }}
      >
        {props.label}
      </Text>
      <Switch
        checked={props.checked}
        accessibilityLabel={props.label}
        onChange={(e) => props.onChange(e.checked)}
        trackStyle={{
          width: 40,
          height: 22,
          borderRadius: 11,
          padding: 2,
          justifyContent: "center",
          backgroundColor: props.checked ? palette().accent : palette().groove,
          borderWidth: SHair.thin,
          borderColor: props.checked
            ? palette().accentBorder
            : palette().borderStrong,
          cursor: "pointer",
        }}
        thumbStyle={{
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: "#FFFFFF",
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.24)",
          translate: props.checked ? 18 : 0,
          transitionProperty: "translate",
          transitionDuration: "140ms",
        }}
      />
    </View>
  );
}

function ColorSwatchRow(props: {
  label: string;
  value: string;
  divider?: boolean;
  allowTransparent?: boolean;
  onSelect: (color: string) => void;
}) {
  const presets = () =>
    props.allowTransparent === false
      ? SUBTITLE_COLOR_PRESETS.filter((hex) => !isFullyTransparentArgb(hex))
      : SUBTITLE_COLOR_PRESETS;

  return (
    <View
      style={{
        paddingHorizontal: SSpace.md,
        paddingVertical: SSpace.sm,
        gap: SSpace.xs,
        borderBottomWidth: props.divider ? SHair.thin : 0,
        borderBottomColor: palette().divider,
      }}
    >
      <Text
        style={{
          fontSize: SType.body,
          fontWeight: "500",
          color: palette().title,
          userSelect: "none",
        }}
      >
        {props.label}
      </Text>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <Each of={presets()} key={(hex) => hex}>
          {(hex) => {
            const selected = () =>
              normalizeColorKey(hex()) === normalizeColorKey(props.value);
            const isTransparent = () => isFullyTransparentArgb(hex());
            const checkColor = () =>
              isTransparent() || isLightArgb(hex()) ? palette().title : "#FFFFFF";

            return (
              <View
                role="button"
                accessibilityLabel={`${props.label} ${hex()}`}
                accessibilityState={{ selected: selected() }}
                onPress={() => props.onSelect(hex())}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: isTransparent()
                    ? palette().page
                    : argbHexToCss(hex()),
                  borderWidth: selected() ? 2 : SHair.thin,
                  borderColor: selected()
                    ? palette().accent
                    : palette().borderStrong,
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
                hoverStyle={{
                  borderColor: selected()
                    ? palette().accent
                    : palette().titleOther,
                }}
              >
                <If
                  when={isTransparent()}
                  else={
                    <If when={selected()}>
                      <SGlyph name="check" size={11} color={checkColor()} />
                    </If>
                  }
                >
                  <View
                    style={{
                      width: 16,
                      height: 1.5,
                      backgroundColor: palette().red,
                      rotate: "-45deg",
                    }}
                  />
                </If>
              </View>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

function ControlsStack(props: { showBottomReset?: boolean }) {
  const style = () => subtitleStyleStore.style();

  function patch(next: Partial<SubtitleStyle>) {
    void subtitleStyleStore.update(next);
  }

  return (
    <View style={{ gap: SSpace.md }}>
      {/* Consolidated Typography & Position Card */}
      <SCardSection title={t("subtitleStudio.sectionTypography")}>
        <SliderRow
          label={t("subtitleStudio.size")}
          valueText={`${Math.round(style().fontSize)} px`}
          value={style().fontSize}
          min={12}
          max={64}
          step={1}
          divider
          onChange={(fontSize) => patch({ fontSize: Math.round(fontSize) })}
        />
        <SliderRow
          label={t("subtitleStudio.lineHeight")}
          valueText={style().lineHeight.toFixed(2)}
          value={style().lineHeight}
          min={1}
          max={2.5}
          step={0.05}
          divider
          onChange={(lineHeight) =>
            patch({ lineHeight: Math.round(lineHeight * 20) / 20 })
          }
        />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: SSpace.md,
            paddingVertical: SSpace.sm,
            gap: SSpace.sm,
            borderBottomWidth: SHair.thin,
            borderBottomColor: palette().divider,
          }}
        >
          <Text
            style={{
              fontSize: SType.body,
              fontWeight: "500",
              color: palette().title,
              userSelect: "none",
            }}
          >
            {t("subtitleStudio.weight")}
          </Text>
          <SSegmentedControl
            compact
            options={getWeightOptions()}
            value={style().fontWeight}
            onChange={(fontWeight) => patch({ fontWeight })}
          />
        </View>
        <ColorSwatchRow
          label={t("subtitleStudio.textColor")}
          value={style().color}
          allowTransparent={false}
          divider
          onSelect={(color) => patch({ color })}
        />
        <SliderRow
          label={t("subtitleStudio.verticalPosition")}
          valueText={formatVerticalPositionLabel(style().verticalPosition)}
          value={style().verticalPosition}
          min={0}
          max={100}
          step={1}
          onChange={(verticalPosition) =>
            patch({ verticalPosition: Math.round(verticalPosition) })
          }
        />
      </SCardSection>

      {/* Consolidated Background & Outline Card */}
      <SCardSection title={t("subtitleStudio.sectionBackdrop")}>
        <SwitchRow
          label={t("subtitleStudio.showBackground")}
          checked={style().showBackground}
          divider
          onChange={(showBackground) => patch({ showBackground })}
        />
        <If when={style().showBackground}>
          <ColorSwatchRow
            label={t("subtitleStudio.backgroundColor")}
            value={style().backgroundColor}
            divider
            onSelect={(backgroundColor) => patch({ backgroundColor })}
          />
        </If>
        <SwitchRow
          label={t("subtitleStudio.enableOutline")}
          checked={style().outlineEnabled}
          divider={style().outlineEnabled}
          onChange={(outlineEnabled) => patch({ outlineEnabled })}
        />
        <If when={style().outlineEnabled}>
          <SliderRow
            label={t("subtitleStudio.outlineWidth")}
            valueText={`${style().outlineWidth.toFixed(1)} px`}
            value={style().outlineWidth}
            min={0.5}
            max={6}
            step={0.5}
            divider
            onChange={(outlineWidth) =>
              patch({ outlineWidth: Math.round(outlineWidth * 2) / 2 })
            }
          />
          <ColorSwatchRow
            label={t("subtitleStudio.outlineColor")}
            value={style().outlineColor}
            onSelect={(outlineColor) => patch({ outlineColor })}
          />
        </If>
      </SCardSection>

      <If when={props.showBottomReset}>
        <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
          <SSecondaryButton
            label={t("subtitleStudio.resetDefaults")}
            icon="undo"
            compact
            onPress={() => {
              void subtitleStyleStore.reset();
              toastStore.show(t("subtitleStudio.toastReset"));
            }}
          />
        </View>
      </If>
    </View>
  );
}

export interface SubtitleStyleStudioProps {
  sideBySide?: boolean;
  embedded?: boolean;
}

export function SubtitleStyleStudio(props: SubtitleStyleStudioProps) {
  return (
    <If
      when={props.sideBySide}
      else={
        <View style={{ gap: SSpace.md }}>
          <SubtitlePreviewStage />
          <ControlsStack showBottomReset />
        </View>
      }
    >
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "flex-start",
          gap: SSpace.lg,
          minHeight: 0,
        }}
      >
        <View style={{ width: 340, flexShrink: 0 }}>
          <SubtitlePreviewStage showReset />
        </View>
        <Scroll
          style={{ flex: 1, height: "100%", minWidth: 0 }}
          contentStyle={{ paddingBottom: SSpace.md, paddingRight: SSpace.xxs }}
        >
          <ControlsStack />
        </Scroll>
      </View>
    </If>
  );
}

export interface SubtitleStyleDialogProps {
  open: boolean;
  closeOnEscape?: boolean;
  onClose: () => void;
}

export function SubtitleStyleDialog(props: SubtitleStyleDialogProps) {
  return (
    <Dialog
      open={props.open}
      animation="fade"
      closeOnEscape={props.closeOnEscape ?? true}
      closeOnBackdropPress
      accessibilityLabel={t("subtitleStudio.title")}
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
        padding: SSpace.lg,
      }}
    >
      <View
        style={{
          width: 840,
          maxWidth: "96%",
          height: 560,
          maxHeight: "88%",
          backgroundColor: palette().page,
          borderRadius: SRadii.xl,
          borderWidth: SHair.base,
          borderColor: palette().border,
          boxShadow: palette().dialogShadow,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            height: 48,
            paddingHorizontal: SSpace.md,
            backgroundColor: palette().dialogHeader,
            borderBottomWidth: SHair.thin,
            borderBottomColor: palette().border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SSpace.xs }}>
            <SGlyph name="sliders" size={15} color={palette().accent} />
            <Text
              style={{
                fontSize: SType.title,
                fontWeight: "600",
                color: palette().titleOther,
                userSelect: "none",
              }}
            >
              {t("subtitleStudio.title")}
            </Text>
          </View>
          <SIconButton
            icon="close"
            label={t("common.close")}
            onPress={props.onClose}
          />
        </View>

        <View style={{ flex: 1, padding: SSpace.md, minHeight: 0 }}>
          <SubtitleStyleStudio sideBySide />
        </View>
      </View>
    </Dialog>
  );
}
