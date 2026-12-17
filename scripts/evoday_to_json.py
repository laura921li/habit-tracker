#!/usr/bin/env python3
"""Convert an Evoday export (.evoday, an NSKeyedArchiver binary plist) into a habit-tracker
merge-import file. Stdlib only.

  python3 -I scripts/evoday_to_json.py EXPORT.evoday OUT.json "Drink water" "Read" ...

Titles are matched case-insensitively against active (non-archived) Evoday habits.
In the app: Settings → Import… → pick OUT.json. Existing habits are kept.
"""
import colorsys, json, pathlib, plistlib, sys, time

SOFT = {  # app palette (js/ui.js COLORS) by hue
    'lavender': '#a08cc4', 'blue': '#7d9cc0', 'teal': '#79a8a9', 'sage': '#7fa58a', 'moss': '#a3b07a',
    'ochre': '#d1a95e', 'terracotta': '#cf8f6e', 'rose': '#c98a9b', 'mauve': '#b88bb0', 'gray': '#9b9a97',
}
# Personal mapping lives in scripts/evoday-map.json (gitignored). Shape:
# {"sections": {"Name": "#hex"}, "habits": {"lowercase title": {"name", "emoji", "section"}},
#  "notePrompts": {"lowercase title": "Prompt?"}}
MAP_FILE = pathlib.Path(__file__).with_name('evoday-map.json')
CFG = json.loads(MAP_FILE.read_text()) if MAP_FILE.exists() else {}
SECTIONS = CFG.get('sections', {})
KNOWN = {k: (v['name'], v.get('emoji', '✅'), v.get('section')) for k, v in CFG.get('habits', {}).items()}
NOTE_HABITS = CFG.get('notePrompts', {})


def soft_color(hex_):
    if not hex_:
        return SOFT['gray']
    r, g, b = (int(hex_[i:i + 2], 16) / 255 for i in (0, 2, 4))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if s < 0.25 or l < 0.15 or l > 0.92:
        return SOFT['gray']
    deg = h * 360
    for limit, name in [(15, 'rose'), (40, 'terracotta'), (60, 'ochre'), (90, 'moss'), (150, 'sage'),
                        (195, 'teal'), (235, 'blue'), (275, 'lavender'), (320, 'mauve'), (360, 'rose')]:
        if deg < limit:
            return SOFT[name]


def main(src, out, wanted):
    outer = plistlib.load(open(src, 'rb'))
    habits = plistlib.loads(outer['$objects'][outer['$top']['root'].data])
    want = [w.lower() for w in wanted]
    by_title = {}
    for h in habits:
        if not h.get('isArchived') and h['title'].lower() in want:
            by_title[h['title'].lower()] = h
    missing = [w for w in wanted if w.lower() not in by_title]
    if missing:
        sys.exit(f'Not found among active Evoday habits: {missing}')

    now = int(time.time() * 1000)
    data = {'app': 'habit-tracker', 'format': 1, 'merge': True, 'source': 'evoday',
            'sections': [], 'habits': [], 'versions': [], 'entries': []}
    used = set()
    for key in want:
        h = by_title[key]
        name, emoji, section = KNOWN.get(key, (h['title'], '✅', None))
        target = 7 if h.get('frequency') == 'daily' else int(h.get('goalPerWeek', 7))
        hid = 'evoday-' + h['id']
        if section:
            used.add(section)
        data['habits'].append({
            'id': hid, 'sectionId': section and 'sec:' + section, 'emoji': emoji,
            'color': soft_color(h.get('color')), 'order': 0,
            'noteEnabled': key in NOTE_HABITS, 'notePrompt': NOTE_HABITS.get(key, ''),
            'startDate': h['startDate'], 'createdAt': now, 'archivedAt': None,
        })
        data['versions'].append({
            'id': hid + '-v1', 'habitId': hid, 'name': name, 'description': '',
            'targetPerWeek': target, 'effectiveFrom': h['startDate'],
            'changeNote': 'Imported from Evoday', 'createdAt': now,
        })
        dates = sorted({d['date'] for d in h['daysCompleted'] if d.get('totalCompleted', 0) > 0})
        data['entries'] += [{'id': f'{hid}|{d}', 'habitId': hid, 'date': d, 'done': True, 'note': '',
                             'updatedAt': now} for d in dates]
        print(f"{name:24} {target}×/wk  from {h['startDate']}  {len(dates):4} days  → {section}")
    data['sections'] = [{'id': 'sec:' + s, 'name': s, 'color': SECTIONS[s]} for s in SECTIONS if s in used]
    json.dump(data, open(out, 'w'), ensure_ascii=False)
    print(f"Wrote {out}: {len(data['habits'])} habits, {len(data['entries'])} days")


if __name__ == '__main__':
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
