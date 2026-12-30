/*!
 * [INPUT]: depends on serde_json::Value
 * [OUTPUT]: exports subtitle_style_to_mpv_props() converting SubtitleStyle JSON to libmpv subtitle property pairs
 * [POS]: pure cross-platform subtitle appearance mapper shared by mpv_worker inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use serde_json::Value as JsonValue;

/// Converts a `SubtitleStyle` JSON object into ordered `(mpv_property, value)` pairs.
///
/// Supports both Flutter's `SubtitleStyle.toMap()` schema (ARGB u32 colors + numeric
/// `fontWeight`) and CSS/TSX hex or `rgba(...)` color strings + boolean `bold`.
pub(crate) fn subtitle_style_to_mpv_props(style: &JsonValue) -> Vec<(&'static str, String)> {
    let font_size = style
        .get("fontSize")
        .and_then(JsonValue::as_f64)
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or(30.0);
    let mpv_font_size = ((font_size * 2.0) / 3.0).round().clamp(8.0, 200.0) as i64;

    let is_bold = style
        .get("bold")
        .and_then(JsonValue::as_bool)
        .unwrap_or_else(|| {
            style
                .get("fontWeight")
                .and_then(JsonValue::as_u64)
                .map(|w| w >= 600)
                .unwrap_or(true)
        });

    let sub_color = style
        .get("color")
        .and_then(parse_color_to_mpv_argb)
        .unwrap_or_else(|| "#FFFFFFFF".to_owned());

    let show_bg = style
        .get("showBackground")
        .and_then(JsonValue::as_bool)
        .unwrap_or(true);
    let sub_back_color = if show_bg {
        style
            .get("backgroundColor")
            .and_then(parse_color_to_mpv_argb)
            .unwrap_or_else(|| "#B3000000".to_owned())
    } else {
        "#00000000".to_owned()
    };

    let outline_enabled = style
        .get("outlineEnabled")
        .and_then(JsonValue::as_bool)
        .unwrap_or(false);
    let outline_width = style
        .get("outlineWidth")
        .and_then(JsonValue::as_f64)
        .filter(|v| v.is_finite() && *v >= 0.0)
        .unwrap_or(2.0);
    let sub_border_size = if outline_enabled {
        format!("{outline_width:.2}")
    } else {
        "0".to_owned()
    };

    let sub_border_color = style
        .get("outlineColor")
        .and_then(parse_color_to_mpv_argb)
        .unwrap_or_else(|| "#FF000000".to_owned());

    let sub_border_style = if show_bg {
        "background-box"
    } else {
        "outline-and-shadow"
    };

    let sub_pos = style
        .get("verticalPosition")
        .and_then(JsonValue::as_f64)
        .filter(|v| v.is_finite())
        .unwrap_or(100.0)
        .round()
        .clamp(0.0, 100.0) as i64;

    vec![
        ("sub-font-size", mpv_font_size.to_string()),
        ("sub-bold", if is_bold { "yes" } else { "no" }.to_owned()),
        ("sub-color", sub_color),
        ("sub-back-color", sub_back_color),
        ("sub-border-style", sub_border_style.to_owned()),
        ("sub-border-size", sub_border_size),
        ("sub-border-color", sub_border_color),
        ("sub-pos", sub_pos.to_string()),
    ]
}

/// Parses a JSON color value (u32 ARGB, `#RGB`, `#RRGGBB`, `#AARRGGBB` matching
/// `src/models/subtitle.ts`, `rgb(...)`, `rgba(...)`) into mpv's `#AARRGGBB` notation.
fn parse_color_to_mpv_argb(val: &JsonValue) -> Option<String> {
    if let Some(num) = val.as_u64() {
        return Some(format!("#{:08X}", num as u32));
    }
    if let Some(num) = val.as_i64() {
        return Some(format!("#{:08X}", num as u32));
    }
    let raw = val.as_str()?.trim();
    if let Some(hex) = raw.strip_prefix('#') {
        match hex.len() {
            6 if hex.bytes().all(|b| b.is_ascii_hexdigit()) => {
                return Some(format!("#FF{}", hex.to_ascii_uppercase()));
            }
            8 if hex.bytes().all(|b| b.is_ascii_hexdigit()) => {
                return Some(format!("#{}", hex.to_ascii_uppercase()));
            }
            3 if hex.bytes().all(|b| b.is_ascii_hexdigit()) => {
                let b = hex.as_bytes();
                return Some(format!(
                    "#FF{}{}{}{}{}{}",
                    (b[0] as char).to_ascii_uppercase(),
                    (b[0] as char).to_ascii_uppercase(),
                    (b[1] as char).to_ascii_uppercase(),
                    (b[1] as char).to_ascii_uppercase(),
                    (b[2] as char).to_ascii_uppercase(),
                    (b[2] as char).to_ascii_uppercase(),
                ));
            }
            _ => return None,
        }
    }
    let inner = raw
        .strip_prefix("rgba(")
        .or_else(|| raw.strip_prefix("rgb("))
        .and_then(|s| s.strip_suffix(')'))?;
    let parts: Vec<&str> = inner.split(',').map(str::trim).collect();
    if parts.len() != 3 && parts.len() != 4 {
        return None;
    }
    let parse_chan = |s: &str| -> Option<u8> {
        let v = s.parse::<f64>().ok()?;
        v.is_finite().then_some(v.clamp(0.0, 255.0).round() as u8)
    };
    let r = parse_chan(parts[0])?;
    let g = parse_chan(parts[1])?;
    let b = parse_chan(parts[2])?;
    let a: u8 = if parts.len() == 4 {
        let af = parts[3].parse::<f64>().ok()?;
        if !af.is_finite() {
            return None;
        }
        if af <= 1.0 {
            (af.clamp(0.0, 1.0) * 255.0).round() as u8
        } else {
            af.clamp(0.0, 255.0).round() as u8
        }
    } else {
        255
    };
    Some(format!("#{a:02X}{r:02X}{g:02X}{b:02X}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::collections::HashMap;

    #[test]
    fn maps_flutter_subtitle_style_json_to_mpv_props() {
        let input = json!({
            "fontSize": 36.0,
            "fontWeight": 600,
            "color": 0xFFFFFFFFu32,
            "backgroundColor": 0xB3000000u32,
            "showBackground": true,
            "outlineEnabled": true,
            "outlineColor": 0xFF112233u32,
            "outlineWidth": 2.5,
            "verticalPosition": 85
        });
        let map: HashMap<_, _> = subtitle_style_to_mpv_props(&input).into_iter().collect();
        assert_eq!(map["sub-font-size"], "24");
        assert_eq!(map["sub-bold"], "yes");
        assert_eq!(map["sub-color"], "#FFFFFFFF");
        assert_eq!(map["sub-back-color"], "#B3000000");
        assert_eq!(map["sub-border-size"], "2.50");
        assert_eq!(map["sub-border-color"], "#FF112233");
        assert_eq!(map["sub-pos"], "85");
    }

    #[test]
    fn maps_css_colors_and_disabled_background_outline() {
        let input = json!({
            "fontSize": 30.0,
            "bold": false,
            "color": "#ffeeaa",
            "backgroundColor": "rgba(0, 0, 0, 0.5)",
            "showBackground": false,
            "outlineEnabled": false,
            "outlineColor": "rgb(10, 20, 30)",
            "outlineWidth": 4.0
        });
        let map: HashMap<_, _> = subtitle_style_to_mpv_props(&input).into_iter().collect();
        assert_eq!(map["sub-font-size"], "20");
        assert_eq!(map["sub-bold"], "no");
        assert_eq!(map["sub-color"], "#FFFFEEAA");
        assert_eq!(map["sub-back-color"], "#00000000");
        assert_eq!(map["sub-border-size"], "0");
        assert_eq!(map["sub-border-color"], "#FF0A141E");
    }

    #[test]
    fn maps_rgba_background_when_enabled() {
        let input = json!({
            "fontSize": 10.0,
            "fontWeight": 400,
            "backgroundColor": "rgba(16, 32, 48, 0.5)",
            "showBackground": true
        });
        let map: HashMap<_, _> = subtitle_style_to_mpv_props(&input).into_iter().collect();
        assert_eq!(map["sub-font-size"], "8");
        assert_eq!(map["sub-bold"], "no");
        assert_eq!(map["sub-back-color"], "#80102030");
        assert_eq!(map["sub-border-style"], "background-box");
    }

    #[test]
    fn rejects_non_finite_rgba_and_clamps_extreme_font_size() {
        let input = json!({
            "fontSize": 9999.0,
            "color": "rgba(10, 20, 30, NaN)",
            "showBackground": false,
            "verticalPosition": 250.0
        });
        let map: HashMap<_, _> = subtitle_style_to_mpv_props(&input).into_iter().collect();
        assert_eq!(map["sub-font-size"], "200");
        assert_eq!(map["sub-color"], "#FFFFFFFF");
        assert_eq!(map["sub-border-style"], "outline-and-shadow");
        assert_eq!(map["sub-pos"], "100");
    }
}
