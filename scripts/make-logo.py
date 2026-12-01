"""Draws Grid's "G" mark as SVG (the source of public/icon.svg and public/logo-mark.svg).

    python3 scripts/make-logo.py icon    > public/icon.svg        # navy square, the app icon
    python3 scripts/make-logo.py mark    > public/logo-mark.svg   # the G on its own, clear background
    python3 scripts/make-logo.py rounded > /tmp/rounded.svg       # rounded tile for unraid/grid-icon.png
    rsvg-convert -w 1024 -h 1024 public/icon.svg -o public/icon.png
    rsvg-convert -w 256 -h 256 /tmp/rounded.svg -o unraid/grid-icon.png

Measured from the supplied artwork. Units: the ring's outer radius is 100,
centred on 0,0, and screen y points down (so -90 degrees is the top).

Layers, bottom to top:
  1. lavender ring, from the top-right end the long way round to the right side
  2. lime on the ring's right end (beside and under the bar)
  3. peach over the lower half, with curved ends on the left and right
  4. the lime bar, rounded on its left end
"""

import math
import sys

# Colour sets: background, top of the ring, the lower sweep, the bar.
PALETTES = {
    "original": {"background": "#2b2849", "top": "#b8a5fa", "sweep": "#fddcb4", "bar": "#e8fb4f"},
    # The Grid look (graphite and hi-vis yellow): the menu mark in apps/web/src/components/GridThemeMark.tsx.
    "grid": {"background": "#0c0d0f", "top": "#dc9e12", "sweep": "#f7d22a", "bar": "#f2f2ef"},
}

OUTER_RADIUS = 100
INNER_RADIUS = 59
TERMINAL_ANGLE = -37  # where the lavender ends at the top right
TERMINAL_CORNER = 9 # rounding on the top-right end's corners
BAR_TOP = -16
BAR_BOTTOM = 17
BAR_LEFT = -3


def point(radius, angle_degrees):
    angle = math.radians(angle_degrees)
    return radius * math.cos(angle), radius * math.sin(angle)


def text(coordinates):
    return f"{coordinates[0]:.2f} {coordinates[1]:.2f}"


def ring_path():
    """The ring from the top-right end, anticlockwise over the top, round the bottom, to angle 0 (hidden under the bar)."""
    corner_angle = math.degrees(TERMINAL_CORNER / OUTER_RADIUS)
    inner_corner_angle = math.degrees(TERMINAL_CORNER / INNER_RADIUS)
    outer_corner = point(OUTER_RADIUS, TERMINAL_ANGLE)
    inner_corner = point(INNER_RADIUS, TERMINAL_ANGLE)
    outer_start = point(OUTER_RADIUS, TERMINAL_ANGLE - corner_angle)
    inner_end = point(INNER_RADIUS, TERMINAL_ANGLE - inner_corner_angle)
    cut_near_outer = point(OUTER_RADIUS - TERMINAL_CORNER, TERMINAL_ANGLE)
    cut_near_inner = point(INNER_RADIUS + TERMINAL_CORNER, TERMINAL_ANGLE)
    return (
        f"M {text(outer_start)} "
        f"A {OUTER_RADIUS} {OUTER_RADIUS} 0 1 0 {OUTER_RADIUS} 0 "
        f"L {INNER_RADIUS} 0 "
        f"A {INNER_RADIUS} {INNER_RADIUS} 0 1 1 {text(inner_end)} "
        f"Q {text(inner_corner)} {text(cut_near_inner)} "
        f"L {text(cut_near_outer)} "
        f"Q {text(outer_corner)} {text(outer_start)} Z"
    )


def peach_clip_path():
    """Everything below two curved cuts: one on the left side of the ring, one on the right."""
    left_outer_edge = point(OUTER_RADIUS, 149)
    left_control = (-81, 2)
    left_inner_edge = point(INNER_RADIUS, 196)
    right_inner_edge = point(INNER_RADIUS, 17)
    right_control = (76, 17)
    right_outer_edge = point(OUTER_RADIUS, 19)
    return (
        f"M {text(point(120, 149))} L {text(left_outer_edge)} "
        f"Q {text(left_control)} {text(left_inner_edge)} L {text(point(30, 196))} "
        f"L {text(point(30, 17))} L {text(right_inner_edge)} "
        f"Q {text(right_control)} {text(right_outer_edge)} L {text(point(120, 19))} "
        f"L 130 130 L -130 130 Z"
    )


def mark_group(prefix, colours):
    ring = ring_path()
    bar_radius = (BAR_BOTTOM - BAR_TOP) / 2
    # The bar's right end follows the ring's outside edge.
    bar_end_top = math.sqrt(OUTER_RADIUS**2 - BAR_TOP**2)
    bar_end_bottom = math.sqrt(OUTER_RADIUS**2 - BAR_BOTTOM**2)
    return f"""
  <defs>
    <clipPath id="{prefix}-peach"><path d="{peach_clip_path()}"/></clipPath>
    <clipPath id="{prefix}-lime"><rect x="20" y="{BAR_TOP}" width="100" height="80"/></clipPath>
  </defs>
  <path d="{ring}" fill="{colours['top']}"/>
  <path d="{ring}" fill="{colours['bar']}" clip-path="url(#{prefix}-lime)"/>
  <path d="{ring}" fill="{colours['sweep']}" clip-path="url(#{prefix}-peach)"/>
  <path d="M {BAR_LEFT + bar_radius} {BAR_TOP} H {bar_end_top:.2f}
           A {OUTER_RADIUS} {OUTER_RADIUS} 0 0 1 {bar_end_bottom:.2f} {BAR_BOTTOM} H {BAR_LEFT + bar_radius}
           A {bar_radius} {bar_radius} 0 0 1 {BAR_LEFT + bar_radius} {BAR_TOP} Z" fill="{colours['bar']}"/>"""


def svg(kind, palette):
    colours = PALETTES[palette]
    if kind == "mark":  # the G on its own, clear background
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-104 -104 208 208">{mark_group("mark", colours)}\n</svg>\n'
    if kind == "icon":  # full navy square, G inside the middle 67%, inside the round crop (safe for Android's round crop)
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 -150 300 300">\n'
            f'  <rect x="-150" y="-150" width="300" height="300" fill="{colours['background']}"/>{mark_group("icon", colours)}\n</svg>\n'
        )
    if kind == "tight":  # square cropped close round the G, like the app's small menu mark (/icon/96)
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-124 -124 248 248">\n'
            f'  <rect x="-124" y="-124" width="248" height="248" fill="{colours["background"]}"/>{mark_group("tight", colours)}\n</svg>\n'
        )
    if kind == "rounded":  # rounded-square app tile with clear corners (Unraid)
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 -150 300 300">\n'
            f'  <rect x="-150" y="-150" width="300" height="300" rx="68" fill="{colours['background']}"/>{mark_group("rounded", colours)}\n</svg>\n'
        )
    raise SystemExit(f"unknown kind {kind}")


if __name__ == "__main__":
    sys.stdout.write(svg(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "original"))
