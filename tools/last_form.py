#!/usr/bin/env python3
"""Write where the table stands in windows under the desktop's least: just under it, in lastForm.json, and in the
compact table's, for tablets and narrow windows, in compactForm.json, both in tests/unit/fixtures.

    python3 tools/last_form.py            writes the fixtures
    python3 tools/last_form.py --check    says whether the fixtures are what this writes

The rules are the ones of src/table/geometry/layout.ts, the desktop's, the last form and the compact one, written apart
from it so that each checks the other. Where a rule changes on purpose, change it in both by hand, then write the
fixtures again: copying the web app's own answers into them would check nothing.

A row is [players, window width, window height, long names, watched, kind, the table's scale, scores open and trick
panel shown, the table centre's y, your card's y], and for the compact table, the size of the side players' names and of
yours, in pixels, then 1 where your card is the one-row card and 0 where it is the slim one. The kind is D where the
desktop's rules fit, U or B for the last form with and without the bid strip's question, W for a watched game's last
form, C or N for the compact table with and without the question, and X where nothing fits. The last form's rows end with
the same 1 or 0.

It needs only Python, and takes well under a minute. The files it writes are committed.
"""

import json
import math
import pathlib
import sys
from collections import namedtuple

FIXTURES = pathlib.Path(__file__).resolve().parent.parent / 'tests' / 'unit' / 'fixtures'

# The windows just under the desktop's least, the menu bar's 46 pixels included.
WINDOWS = [
    (1366, 685), (1366, 670), (1366, 650), (1366, 630), (1366, 620), (1366, 610), (1366, 600), (1366, 590),
    (1280, 720), (1280, 680), (1280, 650), (1280, 620), (1280, 600), (1240, 700), (1200, 640), (1200, 610),
    (1161, 720), (1161, 650), (1161, 620), (1161, 590), (1161, 584), (1500, 584), (1920, 600), (1161, 900),
    (1161, 1100), (1300, 1300),
]
MENU_BAR = 46

# The compact table's windows, which have no menu bar: sideways, then upright.
COMPACT_WINDOWS = [
    (950, 600), (960, 600), (1024, 600), (1024, 640), (1024, 690), (1024, 768), (1100, 700), (1133, 660), (1149, 640),
    (1150, 640), (1160, 620), (1180, 740), (1180, 820), (1200, 680), (1280, 660), (1280, 752), (1365, 600),
    (1365, 1024), (950, 950), (1920, 640),
    (1024, 1366), (960, 1000), (834, 1194), (820, 1180), (744, 1133), (701, 1000),
]
# From this width its round panel is on one line, and below it on two.
ROUND_ONE_LINE = 1150

# The table, in its own units.
CENTRE = (768.0, 512.0)
WOOD = 510.0
RIM_AIR = 22.0
PANEL = (259.0, 118.0)
SLIM = (227.0, 86.0)
ICON = (62.0, 62.0)
HAND_CARD = 225.0
CARD_ASPECT = 167.0869141 / 242.6669922
# The compact table's bids are this far apart at the least, for a finger, and it gives its edge panels no more of its
# width than leaves it this share.
FINGER = 44 / 52
OPEN_SHARE = 0.8
# Its corner buttons, three of them, in the window's pixels.
SQUARE = 48.0
SQUARE_GAP = 6.0
# With the table solved, the players' names grow to this many pixels where there is room, and your card moves down.
NAME_BIGGEST = 28.0
NAME_STEP = 0.5
DOWN_STEP = 2.0
# In the last form and the compact one at least half of each of your cards shows: your card starts this many card heights
# down your hand at the least, a little more than half for the outer cards stand lower. Where it cannot be lowered so
# far it is the one-row card, in the units of its own and at the least size of the names, 22 pixels of 25, 8 pixels up
# from the window's foot.
HALF = 0.55
ROW = (259.0, 46.0)
ROW_SCALE = 22 / 25
# The other players' corners, from the one after you clockwise, for two players and up.
CORNERS = [
    [(628, -140)],
    [(96, 49), (1160, 49)],
    [(-34, 453), (628, -140), (1290, 453)],
    [(-24, 611), (96, 49), (1160, 49), (1280, 611)],
    [(1, 700), (96, 49), (628, -140), (1160, 49), (1255, 700)],
]

# In the window's pixels.
INSET = 8.0
GAP = 6.0
STRIP_AIR = 12.0
BUTTON_GAP = 14
TAB_OVERLAP = 2
HAIR = 0.01

STEP = 0.002
KEEP_FULL = 0.92
FAR = 1e6

# What a layout is made by. `forms` are tried in turn: whether the top card is slim, whether yours is, and whether the
# corner buttons are icons. `cover` is how far down your hand your card starts, in card heights. The compact table is
# the last form with the side cards slim, three square buttons, and edge panels that close to their tabs. `half` says
# whether at least half of each of your cards must show.
Rules = namedtuple('Rules', 'forms squeezes least cover low compact half')


def desktop_forms(seats):
    if seats <= 4:
        return [(0, 0, 0), (1, 0, 0), (1, 1, 0), (1, 1, 1)]
    return [(0, 0, 0), (1, 0, 0), (1, 0, 1)]


DESKTOP = Rules(desktop_forms, (1, 0.8, 0.6, 0.4, 0.2, 0), 0.40, 0.75, False, False, False)
LAST = Rules(lambda seats: [(1, 1, 1)], (0,), 0.35, 0.30, True, False, True)
COMPACT = LAST._replace(compact=True)

Table = namedtuple('Table', 'seats watched rules')


# A rectangle is (left, top, right, bottom).
def rect(x, y, w, h):
    return (x, y, x + w, y + h)


def moved(r, by):
    return (r[0] + by[0], r[1] + by[1], r[2] + by[0], r[3] + by[1])


def clamp(low, value, high):
    return min(max(low, value), high)


def apart(a, b):
    return a[2] + GAP <= b[0] or b[2] + GAP <= a[0] or a[3] + GAP <= b[1] or b[3] + GAP <= a[1]


def on_wood(r, p):
    near = (clamp(r[0], p['centre'][0], r[2]), clamp(r[1], p['centre'][1], r[3]))
    return math.hypot(near[0] - p['centre'][0], near[1] - p['centre'][1]) < WOOD * p['board']


def card_size(height):
    return (max(1, round(height * CARD_ASPECT)), max(1, round(height)))


def spot(seats, step):
    """A player's panel at the place the table gives it, `step` seats clockwise from yours."""
    x, y = CORNERS[seats - 2][step - 1]
    return (x + 140 - PANEL[0] / 2, y + 59 - PANEL[1] / 2, *PANEL)


def is_top(seats, step):
    at = spot(seats, step)
    return at[1] + at[3] < 0


def widest_fan(count=8):
    """The bounds of your hand of eight cards, in the table's units."""
    w, h = card_size(HAND_CARD)
    bounds = [1e9, 1e9, -1e9, -1e9]
    gaps = count - 1
    pitch = max(0, min(84, (720 - w) / gaps))
    span = gaps * pitch + w
    for index in range(count):
        along = index - gaps / 2
        left = CENTRE[0] - span / 2 + index * pitch
        top = 850 + 1.6 * along * along
        turn = math.radians(1.9 * along)
        arm = 0.8 * h
        pivot = (left + w / 2, top + 1.3 * h)
        middle = (pivot[0] + arm * math.sin(turn), pivot[1] - arm * math.cos(turn))
        for dx in (-w / 2, w / 2):
            for dy in (-h / 2, h / 2):
                x = middle[0] + dx * math.cos(turn) - dy * math.sin(turn)
                y = middle[1] + dx * math.sin(turn) + dy * math.cos(turn)
                bounds = [min(bounds[0], x), min(bounds[1], y), max(bounds[2], x), max(bounds[3], y)]
    return bounds


FAN = widest_fan()


def sizes_for(seats, wide):
    """The web app's panels at their largest, in their own units, with short names or with the longest."""
    height = (102, 129, 155, 181, 208)[seats - 2]
    return {
        'scores': (236 if wide else 214, height),
        'folded': (152 if wide else 130, height),
        'trick': (264, 145),
        'round': (228, 97),
        'history': (227 if wide else 201, 76),
        'last': (188 if wide else 159, 76),
        'strip': (560, 134),
        'bare': (560, 84),
    }


def fit_scale(view):
    return min((view[0] - 32) / 1880, (view[1] - 18) / 1324)


def scales_for(view, squeeze):
    """Each piece's scale: its text's own size in this view, between a least and a most, squeezed toward the least."""
    fit = fit_scale(view)

    def sized(own, low, high):
        return low + (clamp(low, own, high) - low) * squeeze

    s = {
        'top': sized(1.25 * 19 * fit, 15, 24) / 19,
        'seat': sized(1.4 * 25 * fit, 22, 34) / 25,
        'you': sized(1.4 * 25 * fit, 22, 34) / 25,
        'edge': sized(1.25 * 17 * 1.2 * fit, 15, 24) / 17,
        'round': sized(1.25 * 14.5 * 1.2 * fit, 15, 24) / 14.5,
        'button': sized(1.25 * 21 * fit, 15, 24) / 21,
        'strip': sized(34 * fit, 22, 36) / 34,
        'hand': sized(HAND_CARD * fit, 115, 300) / HAND_CARD,
    }
    s['tab'] = (round(1.4 * s['edge'] * 17), round(3.6 * s['edge'] * 17))
    return s


def beside(rim, size, left, top):
    """A card beside the table, its inner edge just outside the rim at its own height."""
    near = clamp(top, 0, top + size[1])
    inner = math.sqrt(rim * rim - near * near) if abs(near) < rim else 0
    return rect(-inner - size[0] if left else inner, top, *size)


def place_cards(table, p, forms, s):
    """The players' cards about the table's centre."""
    board = p['board']
    rim = (WOOD + RIM_AIR) * board
    cards = [None] * table.seats
    for step in range(1, table.seats):
        at = spot(table.seats, step)
        middle = (at[0] + at[2] / 2, at[1] + at[3] / 2)
        if is_top(table.seats, step):
            w, h = (side * s['top'] for side in (SLIM if forms[0] else PANEL))
            cards[step] = rect((middle[0] - CENTRE[0]) * board - w / 2, -rim - h, w, h)
            continue
        size = tuple(side * s['seat'] for side in (SLIM if table.rules.compact else PANEL))
        left = middle[0] < CENTRE[0]
        card = beside(rim, size, left, (middle[1] - CENTRE[1]) * board - size[1] / 2)
        if not apart(card, p['fan']):
            card = beside(rim, size, left, min(card[1], p['fan'][1] - GAP - size[1]))
        cards[step] = card
    w, h = (side * s['you'] for side in (SLIM if forms[1] else PANEL))
    # Six by the desktop's rules keep the card on the hand's place, watched or not.
    outside = table.watched and (table.seats < 6 or table.rules.low)
    on_hand = p['fan'][1] + table.rules.cover * HAND_CARD * s['hand'] + s.get('down', 0)
    cards[0] = rect(-w / 2, rim if outside else on_hand, w, h)
    p['cards'] = cards


def clear_corners(table, p):
    """Moves a side card that touches a corner panel down until it is clear of it."""
    rim = (WOOD + RIM_AIR) * p['board']
    buttons = (p['history'][0], p['history'][1], p['last'][2], p['last'][3])
    for step in range(1, table.seats):
        if is_top(table.seats, step):
            continue
        card = p['cards'][step]
        for corner in (p['round'], buttons):
            if not apart(card, corner):
                size = (card[2] - card[0], card[3] - card[1])
                left = (card[0] + card[2]) / 2 < p['centre'][0]
                card = moved(beside(rim, size, left, corner[3] + GAP + 0.01 - p['centre'][1]), p['centre'])
        p['cards'][step] = card


def edge_middle(table, view, p, left):
    """How far down an edge panel stands: half way, or between a lower side card and the window's foot."""
    if table.seats not in (4, 5):
        return view[1] / 2
    card, least = None, 0
    for step in range(1, table.seats):
        at = spot(table.seats, step)
        away = abs(at[1] + at[3] / 2 - CENTRE[1])
        on_left = at[0] + at[2] / 2 < CENTRE[0]
        if on_left == left and not is_top(table.seats, step) and (card is None or away < least):
            card, least = p['cards'][step], away
    return (card[3] + GAP + view[1] - INSET) / 2 if card else view[1] / 2


def place_edges(table, view, p, s, sizes):
    tab_w, tab_h = s['tab']
    k = s['edge']
    left, right = edge_middle(table, view, p, True), edge_middle(table, view, p, False)
    if table.rules.low:
        left = min(left, view[1] - INSET - max(sizes['trick'][1] * k, tab_h) / 2)
        right = min(right, view[1] - INSET - max(sizes['scores'][1] * k, tab_h) / 2)

    def scores(size):
        panel = rect(view[0] - INSET - size[0] * k, right - size[1] * k / 2, size[0] * k, size[1] * k)
        return [panel, rect(panel[0] - tab_w + TAB_OVERLAP, right - tab_h / 2, tab_w, tab_h)]

    trick = rect(INSET, left - sizes['trick'][1] * k / 2, sizes['trick'][0] * k, sizes['trick'][1] * k)
    p['scores folded'] = scores(sizes['folded'])
    if table.rules.compact:
        p['scores folded'] = [rect(view[0] - tab_w, right - tab_h / 2, tab_w, tab_h)]
    p['scores open'] = scores(sizes['scores'])
    p['trick shown'] = [trick, rect(trick[2] - TAB_OVERLAP, left - tab_h / 2, tab_w, tab_h)]
    p['trick hidden'] = [rect(0, left - tab_h / 2, tab_w, tab_h)]


def arrange(table, view, board, forms, s, sizes):
    """Everything at this scale of the table, whether or not it fits."""
    low = table.rules.low
    handless = table.watched and low
    p = {'board': board, 'forms': forms, 'scales': s}
    p['fan'] = (0, FAR, 0, FAR) if handless else rect(
        (FAN[0] - CENTRE[0]) * s['hand'],
        (FAN[1] - CENTRE[1]) * board,
        (FAN[2] - FAN[0]) * s['hand'],
        (FAN[3] - FAN[1]) * s['hand'],
    )
    place_cards(table, p, forms, s)

    # The last form counts your hand neither for the height nor for centring it.
    reach = p['cards'] if low else [p['fan'], *p['cards']]
    top = min([-WOOD * board] + [r[1] for r in reach])
    foot = max([WOOD * board] + [r[3] for r in reach])
    p['fits'] = foot - top <= view[1] - 2 * INSET and WOOD * board <= view[0] / 2 - INSET
    # Your card moved down may be left out of the centring, so that the table stays where it is.
    uncounted = s.get('down', 0) * (1 - s.get('follows', 1))
    p['centre'] = (view[0] / 2, (view[1] - (top + foot - uncounted)) / 2)
    p['cards'] = [moved(r, p['centre']) for r in p['cards']]
    fan = moved(p['fan'], p['centre'])
    p['fan'] = (fan[0], fan[1], fan[2], min(fan[3], float(view[1]))) if low and not handless else fan

    history, last = (ICON, ICON) if forms[2] else (sizes['history'], sizes['last'])
    k = s['button']
    p['history'] = rect(INSET, INSET, history[0] * k, history[1] * k)
    p['last'] = rect(p['history'][2] + BUTTON_GAP * k, INSET, last[0] * k, last[1] * k)
    if table.rules.compact:
        p['history'] = rect(INSET, INSET, SQUARE, SQUARE)
        p['last'] = rect(INSET + 2 * (SQUARE + SQUARE_GAP), INSET, SQUARE, SQUARE)
    w, h = sizes['round'][0] * s['round'], sizes['round'][1] * s['round']
    p['round'] = rect(view[0] - INSET - w, INSET, w, h)
    if low:
        clear_corners(table, p)
    place_edges(table, view, p, s, sizes)

    tray = card_size(205.2 if table.seats <= 4 else 181.2)[1] + 18
    under_tray = p['centre'][1] + tray / 2 * board
    p['strip room'] = FAR if handless else p['fan'][1] - under_tray - sizes['strip'][1] * s['strip']
    return p


def clear_of(panels, others, p):
    return all(
        all(apart(panel, other) for other in others) and apart(panel, p['fan']) and not on_wood(panel, p)
        for panel in panels
    )


def check(view, p):
    """Whether it fits, and which edge panels may then be open."""
    buttons = (p['history'][0], p['history'][1], p['last'][2], max(p['history'][3], p['last'][3]))
    fixed = [*p['cards'], buttons, p['round']]
    if not p['fits'] or p['round'][0] < p['last'][2] + GAP or p['strip room'] < STRIP_AIR:
        return False
    for r in fixed:
        if r[0] < INSET - HAIR or r[1] < INSET - HAIR or r[2] > view[0] - INSET + HAIR or r[3] > view[1] - INSET + HAIR:
            return False
    if not all(apart(a, b) for at, a in enumerate(fixed) for b in fixed[at + 1:]):
        return False
    if not all(apart(r, p['fan']) and not on_wood(r, p) for r in fixed[1:]):
        return False
    if not clear_of(p['scores folded'] + p['trick hidden'], fixed, p):
        return False
    p['scores fit'] = clear_of(p['scores open'], fixed, p)
    # A compact table's scores fold to their tab, which the trick panel at the other edge cannot reach.
    scores = p['scores open'] if p['scores fit'] else p['scores folded']
    p['trick fits'] = clear_of(p['trick shown'], [*fixed, scores[0]], p)
    return True


def first_of(start, end, at):
    """The first answer as the table's scale goes from `start` to `end`, up or down, a step at a time."""
    by = -STEP if end < start else STEP
    for step in range(int(math.floor(abs(end - start) / STEP + 1e-9)) + 1):
        found = at(start + step * by)
        if found:
            return found
    return None


def solve(table, view, sizes):
    rules = table.rules
    cap = KEEP_FULL * fit_scale(view)
    most = min((view[0] / 2 - INSET) / WOOD, (view[1] - 2 * INSET) / (2 * WOOD))
    if most < rules.least:
        return None

    def arranged(board, forms, s):
        p = arrange(table, view, board, forms, s, sizes)
        return p if check(view, p) else None

    for squeeze in rules.squeezes:
        s = scales_for(view, squeeze)
        if rules.compact:
            # Its round panel is measured in the window's pixels, as it is drawn.
            s.update(strip=max(s['strip'], FINGER), round=1)
        chosen = None
        for at, forms in enumerate(rules.forms(table.seats)):
            found = first_of(most, rules.least, lambda board: arranged(board, forms, s))
            if not found:
                continue
            if found['board'] >= cap:
                # With a smaller form in use the table stands at its cap, or as little above it as fits.
                chosen = found
                if at > 0:
                    chosen = first_of(cap, found['board'], lambda board: arranged(board, forms, s)) or found
                break
            if not chosen or found['board'] > chosen['board'] + 1e-9:
                chosen = found
        if chosen:
            chosen = opened(table, view, sizes, chosen, cap, arranged)
            if rules.compact:
                chosen = eased(table, chosen, arranged)
            elif rules.half:
                chosen = lowered(table, view, chosen)
            return ruled(table, view, chosen) if rules.half else chosen
    return None


def opened(table, view, sizes, p, cap, arranged):
    """The table given up to its cap for the edge panels: both open, the scores, the trick panel, or neither."""
    floor = max(min(p['board'], cap), table.rules.least)
    if table.rules.compact:
        floor = max(floor, OPEN_SHARE * p['board'])
    for scores, trick in ((1, 1), (1, 0), (0, 1)):
        def roomy(board):
            q = arranged(board, p['forms'], p['scales'])
            return q if q and q['scores fit'] >= scores and q['trick fits'] >= trick else None

        q = first_of(p['board'], floor, roomy)
        if q:
            return {**q, 'open': f'{scores}{trick}'}
    return {**p, 'open': '00'}


def eased(table, p, arranged):
    """A compact table's cards in the room it leaves, at the same scale and with the same edge panels open: the side
    cards as large as fit, your card as far down as fits, to just under your hand, the table moving up for it if it can,
    then yours and the top one too."""

    def first(tries, now):
        for change in tries:
            q = arranged(p['board'], p['forms'], {**now['scales'], **change})
            if q and (p['open'][0] == '0' or q['scores fit']) and (p['open'][1] == '0' or q['trick fits']):
                return {**q, 'open': p['open']}
        return now

    def names(biggest, least):
        size = biggest
        while size > least + 1e-9:
            yield size / 25
            size -= NAME_STEP

    now = first(({'seat': size} for size in names(NAME_BIGGEST, 22)), p)
    if not table.watched:
        under = (FAN[3] - FAN[1] - table.rules.cover * HAND_CARD) * now['scales']['hand'] + GAP
        downs = []
        while under > 0:
            downs += [{'down': under, 'follows': share} for share in (1, 0.75, 0.5, 0.25, 0)]
            under -= DOWN_STEP
        now = first(downs, now)
    both = names(now['scales']['seat'] * 25, now['scales']['top'] * 25)
    return first(({'top': size, 'you': max(size, 22 / 25)} for size in both), now)


def lowered(table, view, p):
    """The plain last form's card on your hand, as low as fits, from just under your hand upward 2 pixels at a time, and no
    higher than leaves half of each of your cards showing. Only your card is moved, and everything is checked again with it
    there, so the table, the other cards and the edge panels stay where they were."""
    if table.watched:
        return p
    under = (FAN[3] - FAN[1] - table.rules.cover * HAND_CARD) * p['scales']['hand'] + GAP
    least = (HALF - table.rules.cover) * HAND_CARD * p['scales']['hand']
    while under >= least - 1e-9:
        left, top, right, foot = p['cards'][0]
        q = {**p, 'cards': [(left, top + under, right, foot + under), *p['cards'][1:]]}
        if check(view, q) and (p['open'][0] == '0' or q['scores fit']) and (p['open'][1] == '0' or q['trick fits']):
            return {**q, 'open': p['open']}
        under -= DOWN_STEP
    return p


def ruled(table, view, p):
    """Your card where at least half of each of your cards shows: the slim one if it starts HALF a card down your hand or
    more, else the one-row card at the window's foot, 8 pixels in. Nothing else moves."""
    if table.watched:
        return p
    if p['cards'][0][1] - p['fan'][1] >= HALF * HAND_CARD * p['scales']['hand'] - 1e-6:
        return p
    w, h = ROW[0] * ROW_SCALE, ROW[1] * ROW_SCALE
    row = rect(view[0] / 2 - w / 2, view[1] - INSET - h, w, h)
    return {**p, 'cards': [row, *p['cards'][1:]], 'row': True}


def answer(seats, view, wide, watched):
    sizes = sizes_for(seats, wide)
    attempts = [('D', DESKTOP, sizes)]
    if watched:
        attempts.append(('W', LAST, sizes))
    else:
        attempts += [('U', LAST, sizes), ('B', LAST, {**sizes, 'strip': sizes['bare']})]
    for kind, rules, with_sizes in attempts:
        p = solve(Table(seats, watched, rules), view, with_sizes)
        if p:
            return [kind, round(p['board'], 6), p['open'], round(p['centre'][1], 3), round(p['cards'][0][1], 3), int(p.get('row', False))]
    return ['X']


def compact_answer(seats, view, wide, watched):
    """A compact table with the question, or where the window is not upright, without it."""
    sizes = {**sizes_for(seats, wide), 'round': (372, 48) if view[0] >= ROUND_ONE_LINE else (226, 56)}
    attempts = [('C', sizes)]
    if not watched and view[1] <= view[0]:
        attempts.append(('N', {**sizes, 'strip': sizes['bare']}))
    for kind, with_sizes in attempts:
        p = solve(Table(seats, watched, COMPACT), view, with_sizes)
        if p:
            sizes_of = [round(p['scales'][card] * 25, 3) for card in ('seat', 'you')]
            return [kind, round(p['board'], 6), p['open'], round(p['centre'][1], 3), round(p['cards'][0][1], 3), *sizes_of, int(p.get('row', False))]
    return ['X']


def text(windows, answered):
    rows = [
        [seats, width, height, int(wide), int(watched), *answered(seats, (width, height), wide, watched)]
        for watched in (False, True)
        for wide in (False, True)
        for width, height in windows
        for seats in range(2, 7)
    ]
    lines = ',\n'.join('    ' + json.dumps(row, separators=(',', ':')) for row in rows)
    return '{\n  "rows": [\n' + lines + '\n  ]\n}\n'


def below_bar(seats, window, wide, watched):
    return answer(seats, (window[0], window[1] - MENU_BAR), wide, watched)


def main():
    made = {'lastForm.json': text(WINDOWS, below_bar), 'compactForm.json': text(COMPACT_WINDOWS, compact_answer)}
    if '--check' in sys.argv[1:]:
        differs = [name for name, rows in made.items() if (FIXTURES / name).read_text() != rows]
        print(f'what this writes differs from {", ".join(differs)}' if differs else 'the fixtures are what this writes')
        sys.exit(1 if differs else 0)
    for name, rows in made.items():
        (FIXTURES / name).write_text(rows)
        print(f'{FIXTURES / name}: {rows.count("],") + 1} rows')


if __name__ == '__main__':
    main()
