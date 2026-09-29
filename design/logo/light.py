"""
One light model for the HsuLab mark: the 3D build-up and the vector logo both come from it.

preview-3d.html lights the metal in its own shader with these constants: a key light from
the front left, a green lamp above the stem, a studio reflection, lower surfaces sitting deeper
in the light, and the shadow the tall stem throws onto the lower step. Seen from straight above, every top face has the same normal and
view direction, so its colour depends only on its height and its distance from the lamp.
This script evaluates exactly that and writes it as SVG gradients: the upper level (stem),
the lower level (connector and block) and the stem's shadow across the step.

    python3 light.py   # rewrites the LIGHT block in preview-3d.html, the logo SVGs and
                       # the inline copies in the previews
"""
import json
import math
import re

STEM = "M40 0H86Q92 0 92 6V270Q92 276 86 276H40A40 40 0 0 1 0 236V40A40 40 0 0 1 40 0Z"
# Connector and block; the connector reaches 4 units under the stem so the stem's
# anti-aliased edge blends into metal, not into the background.
LOWER = ("M88 92H158A26 26 0 0 1 184 118V184H88Z"
         "M184 184H266A10 10 0 0 1 276 194V232A44 44 0 0 1 232 276H190Q184 276 184 270Z")
ACCENT = "M196 4H264A8 8 0 0 1 272 12V80A8 8 0 0 1 264 88H196A8 8 0 0 1 188 80V12A8 8 0 0 1 196 4Z"
CELL = 92

# World units are grid cells, centred: x, z in −1.5…1.5 (SVG x, y), y up. Colours are the
# sRGB values written to screen.
LIGHT = {
    "metal": [0.215, 0.235, 0.228],
    "ambient": 0.14,
    "sky": 0.3,
    "key": [-0.6, 1.0, 0.45],  # towards the light; not normalised (the shadow uses the ratio)
    "keyStrength": 0.6,
    "lamp": [-1.0, 3.6, -1.1],
    "lampRange": 2.6,
    "lampColor": [0.27, 0.47, 0.12],  # a soft green light, added on top of the metal
    "depth": 0.3,  # how much darker the floor is than the top of the stem (2 cells up)
    "envLow": [0.015, 0.03, 0.022],
    "envHigh": [0.06, 0.075, 0.08],
    "horizon": [0.07, 0.16, 0.06],
    "softboxLow": [0.42, 0.68, 0.24],
    "softboxHigh": [0.44, 0.55, 0.68],
    "sheenWidth": 0.5,
    "backOffset": 3.3,  # the second softbox, opposite the first
    "backStrength": 0.8,
    "sheenFrom": -0.95,
    "sheenTo": -0.2,
    "spec": 0.12,
    # Walls are dark smoked glass (3D only; the logo shows just the tops).
    "glassBase": [0.015, 0.02, 0.02],
    "glassDeep": [0.02, 0.07, 0.05],
    "glassGreen": [0.36, 0.62, 0.22],
    "glassCool": [0.5, 0.64, 0.78],
    "glassFlow": [0.8, 0.0, -0.6],  # the direction the inner gradient slides with the view
    "glassReflect": [0.62, 0.68, 0.74],
    "rim": [0.78, 0.92, 0.7],
    "pour": [0.72, 0.96, 0.4],  # the glowing front that reveals the glass
    "shadow": 0.36,
    "penumbra": 0.12,
}
# The logo on dark backgrounds: the same light on a paler, silvery metal.
ON_DARK = {**LIGHT, "metal": [0.4, 0.425, 0.418], "envHigh": [0.1, 0.112, 0.116], "lampColor": [0.3, 0.52, 0.14], "shadow": 0.3}


def norm(v):
    length = math.sqrt(sum(c * c for c in v))
    return [c / length for c in v]


def top_color(light, x, z, height):
    """Shader colour of a top face at world (x, z) and the given height, seen from above."""
    lx, ly, lz = norm(light["key"])
    to_lamp = [light["lamp"][0] - x, light["lamp"][1] - height, light["lamp"][2] - z]
    dist2 = sum(c * c for c in to_lamp)
    lamp = max(to_lamp[1] / math.sqrt(dist2), 0) / (1 + dist2 / light["lampRange"] ** 2)
    half = norm([lx, ly + 1, lz])
    spec = light["spec"] * max(half[1], 0) ** 48
    energy = light["ambient"] + light["sky"] + light["keyStrength"] * ly
    horizon = math.exp(-1 / 0.12)  # reflection straight up: R.y = 1
    depth = 1 - light["depth"] * (2 - height) / 2
    return [(m * energy + g * lamp + e + h * horizon + spec) * depth
            for m, g, e, h in zip(light["metal"], light["lampColor"], light["envHigh"], light["horizon"])]


def hex_color(rgb):
    return "#" + "".join(f"{round(min(max(c, 0), 1) * 255):02x}" for c in rgb)


def level_gradient(gid, light, height, stops=40):
    """Radial gradient around the lamp, in SVG units, for one height level."""
    cx = (light["lamp"][0] + 1.5) * CELL
    cy = (light["lamp"][2] + 1.5) * CELL
    reach = max(math.hypot(px - cx, py - cy) for px in (0, 276) for py in (0, 276)) + 4
    parts = []
    for i in range(stops + 1):
        r = reach * i / stops / CELL  # world units
        rgb = top_color(light, light["lamp"][0] + r, light["lamp"][2], height)
        parts.append(f'<stop offset="{i / stops:.4f}" stop-color="{hex_color(rgb)}" />')
    return (f'<radialGradient id="{gid}" gradientUnits="userSpaceOnUse" cx="{cx:.2f}" cy="{cy:.2f}" '
            f'r="{reach:.2f}">{"".join(parts)}</radialGradient>')


def smooth(t):
    return t * t * (3 - 2 * t)


def shadow_gradient(gid, light):
    """The stem's shadow on the lower step: full up to the penumbra, then a smoothstep fade."""
    reach = -light["key"][0] / light["key"][1]  # sideways travel over one cell of height
    w = light["penumbra"]
    x1 = (-0.5 - w + reach + 1.5) * CELL
    x2 = (-0.5 + w + reach + 1.5) * CELL
    return (f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="{x1:.2f}" y1="0" x2="{x2:.2f}" y2="0">'
            + "".join(f'<stop offset="{t:.3f}" stop-color="#000" stop-opacity="{light["shadow"] * smooth(1 - t):.4f}" />'
                      for t in (i / 16 for i in range(17)))
            + "</linearGradient>")


def mark(prefix, light, halo_class="halo"):
    """The mark's inner markup (defs + paint), for a -46 -46 368 368 frame."""
    return "\n".join([
        "<defs>",
        f'<filter id="{prefix}-halo" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="14" /></filter>',
        level_gradient(f"{prefix}-lower", light, 1),
        level_gradient(f"{prefix}-upper", light, 2),
        shadow_gradient(f"{prefix}-shadow", light),
        "</defs>",
        f'<path class="{halo_class}" d="{ACCENT}" fill="#c6f53f" filter="url(#{prefix}-halo)" />',
        f'<path d="{LOWER}" fill="url(#{prefix}-lower)" />',
        f'<path d="{LOWER}" fill="url(#{prefix}-shadow)" />',
        f'<path d="{STEM}" fill="url(#{prefix}-upper)" />',
        f'<path fill="#d1fa55" d="{ACCENT}" />',
    ])


STYLE = """<style>
  .halo { opacity: 0; animation: halo-in 1.4s ease-out 0.3s forwards, breathe 4.8s ease-in-out 1.7s infinite; }
  @keyframes halo-in { to { opacity: 0.5; } }
  @keyframes breathe { 0%, 100% { opacity: 0.5; } 50% { opacity: 0.28; } }
  @media (prefers-reduced-motion: reduce) { .halo { animation: none; opacity: 0.5; } }
</style>"""

HEADER = """<!--
  HsuLab mark on a 3×3 grid (cell 92). Heights, top view:
    2 0 0      left column: the stem (height 2)
    2 1 0      centre: the connector (height 1)
    2 0 1      bottom right: the block (height 1); top right: the lime accent
  The last frame of preview-3d.html seen from straight above: the lit upper and lower
  levels and the stem's shadow across the step. Generated by light.py; edit it there.
-->"""


def standalone(prefix, light):
    return "\n".join([
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-46 -46 368 368" role="img" aria-label="HsuLab">',
        HEADER, STYLE, mark(prefix, light), "</svg>", ""])


open("hsulab-mark-grid.svg", "w").write(standalone("m-light", LIGHT))
open("hsulab-mark-grid-on-dark.svg", "w").write(standalone("m-dark", ON_DARK))

# The 3D preview: its light constants, and its final frame (the halo starts on "on").
inline = "\n".join([
    '<svg id="flat" class="flat" xmlns="http://www.w3.org/2000/svg" viewBox="-46 -46 368 368" role="img" aria-label="HsuLab">',
    STYLE.replace(".halo { opacity: 0; animation", ".halo { opacity: 0; }\n  .on .halo { animation").replace(
        "{ .halo { animation: none; opacity: 0.5; } }", "{ .on .halo { animation: none; opacity: 0.5; } }"),
    mark("final", LIGHT),
    "</svg>"])
page = open("preview-3d.html").read()
page = re.sub(r'<svg id="flat".*?</svg>', lambda _: inline, page, count=1, flags=re.S)
page = re.sub(r"/\* LIGHT:start \*/.*?/\* LIGHT:end \*/",
              lambda _: "/* LIGHT:start */\n      const LIGHT = " + json.dumps(LIGHT) + ";\n      /* LIGHT:end */",
              page, count=1, flags=re.S)
open("preview-3d.html", "w").write(page)

# The overview's symbols.
def symbol(sid, light):
    return f'<symbol id="{sid}" viewBox="-46 -46 368 368">\n' + mark(sid, light, "halo-static") + "\n</symbol>"
overview = open("preview.html").read()
overview = re.sub(r'<symbol id="mark-light".*?</symbol>', lambda _: symbol("mark-light", LIGHT), overview, count=1, flags=re.S)
overview = re.sub(r'<symbol id="mark-dark".*?</symbol>', lambda _: symbol("mark-dark", ON_DARK), overview, count=1, flags=re.S)
open("preview.html", "w").write(overview)
print("light written")
