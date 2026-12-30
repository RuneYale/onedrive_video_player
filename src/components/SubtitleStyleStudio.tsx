/**
 * [INPUT]: depends on View, Text, Scroll from nsh; depends on Dialog, Slider, Switch from nsh/base; depends on t from ../i18n; depends on SubtitleStyle, SUBTITLE_COLOR_PRESETS from ../models/subtitle; depends on subtitleStyleStore from ../stores/subtitleStyleStore; depends on palette, PLAYER_SURFACE, SRadii, SHair from ../theme/smartisan; depends on SGlyph and SControls
 * [OUTPUT]: exports SubtitleStyleStudio embeddable live editor and SubtitleStyleDialog player modal
 * [POS]: real-time subtitle appearance studio in src/components/, embedded in SettingsPage and popped as modal in PlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View } from "nsh";
import type { TextShadowLayer } from "nsh";
import { Dialog, Slider, Switch } from "nsh/base";
import { t } from "../i18n";
import { SUBTITLE_COLOR_PRESETS } from "../models/subtitle";
import type { SubtitleStyle } from "../models/subtitle";
import { subtitleStyleStore } from "../stores/subtitleStyleStore";
import { PLAYER_SURFACE, SHair, SRadii, palette } from "../theme/smartisan";
import {
  SCardSection,
  SIconButton,
  SPrimaryButton,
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

/** Converts `#AARRGGBB` (stored model format) or `#RRGGBB` to CSS `rgba(r, g, b, a)`. */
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
  if (clean.length === 6) {
    return `#${clean}`;
  }
  return hex;
}

function isFullyTransparentArgb(hex: string): boolean {
  const clean = hex.trim().replace(/^#/, "");
  return clean.length === 8 && clean.slice(0, 2) === "00";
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

// ============================================================================
// Live 16:9 Subtitle Preview Stage
// ============================================================================

function SubtitlePreviewStage(props: { height?: number }) {
  const style = () => subtitleStyleStore.style();

  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          width: "100%",
          ...(props.height ? { height: props.height } : { aspectRatio: "16 / 9" }),
          borderRadius: SRadii.lg,
          backgroundColor: PLAYER_SURFACE,
          backgroundImage:
            "radial-gradient(circle at 50% 38%, rgba(91,135,235,0.14) 0%, rgba(11,11,15,0) 68%)",
          borderWidth: SHair.base,
          borderColor: palette().border,
          overflow: "hidden",
          position: "relative",
          alignItems: "center",
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 14,
        }}
      >
        {/* Subtle film watermark centered in stage */}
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
          <SGlyph name="film" size={56} color="rgba(255,255,255,0.06)" />
        </View>

        <View
          style={{
            flexGrow: style().verticalPosition,
            flexShrink: 1,
            flexBasis: 0,
          }}
        />

        {/* Live Subtitle Sample */}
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
              fontSize: Math.min(style().fontSize, 38),
              fontWeight: style().fontWeight,
              lineHeight: Math.round(
                Math.min(style().fontSize, 38) * style().lineHeight,
              ),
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

      <Text
        style={{
          fontSize: 12,
          lineHeight: 18,
          color: palette().subtitle,
          userSelect: "none",
        }}
      >
        {t("subtitleStudio.previewHint")}
      </Text>
    </View>
  );
}

// ============================================================================
// Smartisan Tactile Controls (Slider / Switch / Swatches)
// ============================================================================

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
        paddingHorizontal: 16,
        paddingVertical: 11,
        gap: 4,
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
            fontSize: 13.5,
            fontWeight: "500",
            color: palette().title,
            userSelect: "none",
          }}
        >
          {props.label}
        </Text>
        <Text
          style={{
            fontSize: 12.5,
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
          height: 24,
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
          boxShadow: "0 1px 4px rgba(0, 0, 0, 0.24)",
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
        paddingHorizontal: 16,
        paddingVertical: 11,
        borderBottomWidth: props.divider ? SHair.thin : 0,
        borderBottomColor: palette().divider,
      }}
    >
      <Text
        style={{
          fontSize: 13.5,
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
          borderWidth: SHair.base,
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
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.25)",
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
        paddingHorizontal: 16,
        paddingVertical: 12,
        gap: 10,
        borderBottomWidth: props.divider ? SHair.thin : 0,
        borderBottomColor: palette().divider,
      }}
    >
      <Text
        style={{
          fontSize: 13.5,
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
          gap: 10,
        }}
      >
        <Each of={presets()} key={(hex) => hex}>
          {(hex) => {
            const selected = () =>
              normalizeColorKey(hex()) === normalizeColorKey(props.value);
            const isTransparent = () => isFullyTransparentArgb(hex());

            return (
              <View
                role="button"
                accessibilityLabel={hex()}
                onPress={() => props.onSelect(hex())}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: isTransparent()
                    ? palette().page
                    : argbHexToCss(hex()),
                  borderWidth: selected() ? 2.2 : SHair.base,
                  borderColor: selected() ? palette().accent : palette().borderStrong,
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
                hoverStyle={{
                  borderColor: selected() ? palette().accent : palette().titleOther,
                }}
              >
                <If when={isTransparent()}>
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

// ============================================================================
// Controls Stack
// ============================================================================

function ControlsStack() {
  const style = () => subtitleStyleStore.style();

  function patch(next: Partial<SubtitleStyle>) {
    void subtitleStyleStore.update(next);
  }

  return (
    <View style={{ gap: 16 }}>
      {/* Text Group */}
      <SCardSection title={t("subtitleStudio.sectionText")}>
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
            paddingHorizontal: 16,
            paddingVertical: 11,
            gap: 12,
            borderBottomWidth: SHair.thin,
            borderBottomColor: palette().divider,
          }}
        >
          <Text
            style={{
              fontSize: 13.5,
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
          onSelect={(color) => patch({ color })}
        />
      </SCardSection>

      {/* Position Group */}
      <SCardSection title={t("subtitleStudio.sectionPosition")}>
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

      {/* Background Group */}
      <SCardSection title={t("subtitleStudio.sectionBackground")}>
        <SwitchRow
          label={t("subtitleStudio.showBackground")}
          checked={style().showBackground}
          divider={style().showBackground}
          onChange={(showBackground) => patch({ showBackground })}
        />
        <If when={style().showBackground}>
          <ColorSwatchRow
            label={t("subtitleStudio.backgroundColor")}
            value={style().backgroundColor}
            onSelect={(backgroundColor) => patch({ backgroundColor })}
          />
        </If>
      </SCardSection>

      {/* Outline Group */}
      <SCardSection title={t("subtitleStudio.sectionOutline")}>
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

      {/* Reset Action */}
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
    </View>
  );
}

// ============================================================================
// Embeddable Studio & Modal Dialog
// ============================================================================

export interface SubtitleStyleStudioProps {
  /** Side-by-side layout for wide modal dialogs (left 16:9 preview, right controls). */
  sideBySide?: boolean;
  /** Embedded inside Settings right column. */
  embedded?: boolean;
}

export function SubtitleStyleStudio(props: SubtitleStyleStudioProps) {
  return (
    <If
      when={props.sideBySide}
      else={
        <View style={{ gap: 16 }}>
          <SubtitlePreviewStage height={props.embedded ? 164 : 138} />
          <ControlsStack />
        </View>
      }
    >
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 20,
          minHeight: 0,
        }}
      >
        <View style={{ width: 320 }}>
          <SubtitlePreviewStage />
        </View>
        <Scroll
          style={{ flex: 1, height: "100%" }}
          contentStyle={{ paddingBottom: 12, paddingRight: 4 }}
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
        padding: 24,
      }}
    >
      <View
        style={{
          width: 840,
          maxWidth: "96%",
          height: 580,
          maxHeight: "88%",
          backgroundColor: palette().page,
          borderRadius: SRadii.xl,
          borderWidth: SHair.base,
          borderColor: palette().border,
          boxShadow: palette().dialogShadow,
          overflow: "hidden",
        }}
      >
        {/* Modal Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 20,
            paddingVertical: 14,
            backgroundColor: palette().card,
            borderBottomWidth: SHair.base,
            borderBottomColor: palette().border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <SGlyph name="sliders" size={16} color={palette().accent} />
            <Text
              style={{
                fontSize: 15,
                fontWeight: "600",
                color: palette().title,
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

        {/* Studio Body */}
        <View style={{ flex: 1, padding: 18, minHeight: 0 }}>
          <SubtitleStyleStudio sideBySide />
        </View>

        {/* Modal Footer */}
        <View
          style={{
            flexDirection: "row",
            justifyContent: "flex-end",
            paddingHorizontal: 20,
            paddingVertical: 12,
            backgroundColor: palette().card,
            borderTopWidth: SHair.base,
            borderTopColor: palette().border,
          }}
        >
          <SPrimaryButton
            label={t("common.done")}
            compact
            onPress={props.onClose}
          />
        </View>
      </View>
    </Dialog>
  );
}
