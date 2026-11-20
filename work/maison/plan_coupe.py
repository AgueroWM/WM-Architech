# Plan exact de la maison, coupé dans le modèle Blender (comme un plan d'architecte coupé à 1,10 m).
# blender -b maison_patio.blend --python plan_coupe.py -- <sortie.json>
# Sortie en repère three.js (x, z = -y_blender), en mètres, arrondie au centimètre :
#   { murs: [x0,z0,x1,z1,...], baies: [...], mobilier: [...], arbres: [[x,z,r],...], pieces: [{nom,x,z,m2}] }
import bpy, bmesh, sys, json, math
from mathutils import Vector

out = sys.argv[sys.argv.index('--') + 1]

def group_of(o):
    p = o
    while p.parent:
        if p.parent.name in ('Structure', 'Menuiseries', 'Vitrages', 'Exterieur', 'Jardin', 'Toiture', 'Eclairage') \
                or p.parent.name.startswith('Piece_'):
            return p.parent.name
        p = p.parent
    return ''

def cut(o, z):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    lo = min(v.co.z for v in bm.verts); hi = max(v.co.z for v in bm.verts)
    if not (lo < z < hi):
        bm.free(); return []
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1))
    segs = []
    for e in res['geom_cut']:
        if isinstance(e, bmesh.types.BMEdge):
            a, b = e.verts[0].co, e.verts[1].co
            if (a - b).length > 0.005:
                segs += [round(a.x, 2), round(-a.y, 2), round(b.x, 2), round(-b.y, 2)]
    bm.free()
    return segs

def loops(segs):
    """Chaîne les segments coupés en contours fermés (remplissage des murs)."""
    pts = lambda i: ((segs[i], segs[i + 1]), (segs[i + 2], segs[i + 3]))
    edges = [pts(i) for i in range(0, len(segs), 4)]
    key = lambda p: (round(p[0], 2), round(p[1], 2))
    adj = {}
    for a, b in edges:
        adj.setdefault(key(a), []).append(key(b)); adj.setdefault(key(b), []).append(key(a))
    seen = set(); out = []
    for a, b in edges:
        e = (key(a), key(b))
        if e in seen or e[::-1] in seen:
            continue
        loop = [e[0]]; prev, cur = e[0], e[1]; seen.add(e)
        while cur != loop[0] and len(loop) < 500:
            loop.append(cur)
            nxt = [n for n in adj.get(cur, []) if n != prev and (cur, n) not in seen and (n, cur) not in seen]
            if not nxt:
                break
            seen.add((cur, nxt[0])); prev, cur = cur, nxt[0]
        if len(loop) >= 3:
            out.append([c for p in loop for c in p])
    return out

data = {'murs': [], 'poche': [], 'baies': [], 'mobilier': [], 'arbres': [], 'pieces': []}
for o in bpy.data.objects:
    if o.type != 'MESH' or o.get('vertex_bake') or o.get('terrain') or o.get('rendu_seulement'):
        continue
    g = group_of(o)
    n = o.name
    if g == 'Structure' or n.startswith(('Mur_', 'Cloison', 'Muret', 'Pile')):
        c = cut(o, 1.1)
        data['murs'] += c
        data['poche'] += loops(c)
    elif n.endswith('_Verre') or n.startswith(('Baie_', 'Fenetre_', 'Porte')) or g == 'Menuiseries':
        data['baies'] += cut(o, 1.1)
    elif g.startswith('Piece_') and not n.startswith(('Sol_', 'Tapis', 'Lumiere', 'Plafond')):
        segs = cut(o, 0.42)
        if 'Table' in n or 'Plan' in n or 'Ilot' in n or 'Bureau' in n:
            segs += cut(o, 0.74)
        data['mobilier'] += segs
# socle sur l'eau et pas japonais : contour coupé juste sous leur dessus (le site, autour de la maison)
data['socle'] = []
for n in ('Socle', 'Pas_Sur_Eau'):
    o = bpy.data.objects.get(n)
    if o:
        data['socle'] += cut(o, -0.3)
for o in bpy.data.objects:
    if o.type == 'MESH' and o.name.startswith('Olivier') and o.name.endswith('_Feuillage'):
        co = [o.matrix_world @ v.co for v in o.data.vertices]
        xs = [c.x for c in co]; ys = [c.y for c in co]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        r = ((max(xs) - min(xs)) + (max(ys) - min(ys))) / 4
        data['arbres'].append([round(cx, 2), round(-cy, 2), round(r, 2)])

NOMS = {'Chambre': 'Chambre', 'Salle_De_Bain': 'Salle de bain', 'Entree': 'Entrée', 'Sejour': 'Séjour',
        'Salle_A_Manger': 'Salle à manger', 'Cuisine': 'Cuisine', 'Bureau': 'Bureau'}
for k, nom in NOMS.items():
    s = bpy.data.objects.get('Sol_' + k)
    if not s:
        continue
    co = [s.matrix_world @ v.co for v in s.data.vertices]
    xs = [c.x for c in co]; ys = [c.y for c in co]
    data['pieces'].append({'id': k, 'nom': nom, 'x': round((min(xs) + max(xs)) / 2, 2), 'z': round(-(min(ys) + max(ys)) / 2, 2),
                           'm2': round((max(xs) - min(xs)) * (max(ys) - min(ys)), 1),
                           'rect': [round(min(xs), 2), round(-max(ys), 2), round(max(xs), 2), round(-min(ys), 2)]})
data['pieces'].append({'id': 'Patio', 'nom': 'Patio', 'x': 2.5, 'z': 2.8, 'm2': round(9 * 8.5 + 2.65 * 5, 1),
                       'rect': [-3.0, -1.5, 6.0, 7.0]})
json.dump(data, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('PLAN OK', {k: len(v) for k, v in data.items()})
