# Olivier scanné (Poly Haven « island_tree_01 », CC0) converti pour le temps réel.
#  - tronc et charpentières : maillage scanné décimé ;
#  - feuillage : nuage de cartes (billboard cloud) texturées par des rendus Cycles du vrai feuillage
#    (8 « bouquets » photographiés dans l'arbre lui-même, avec l'ombrage propre de la couronne).
# blender -b --factory-startup --python arbre_scanne.py [-- --apercu]
# Produit : arbre_olivier.blend (objets Olivier_Tronc, Olivier_Branches, Olivier_Feuillage) et tex/olivier_bouquets.png
import bpy, bmesh, math, os, sys, random, time
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'scans', 'models', 'island_tree_01', 'island_tree_01_1k.gltf')
ATLAS = os.path.join(HERE, 'tex', 'olivier_bouquets.png')
OUT = os.path.join(HERE, 'arbre_olivier.blend')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
APERCU = '--apercu' in argv
t0 = time.time()
log = lambda *a: print(f'[{time.time() - t0:6.1f}s]', *a, flush=True)
R = random.Random(4)

TILE_M = 0.66          # largeur réelle couverte par un bouquet (m)
TILES = (4, 2)         # atlas 4 x 2
TPX = 512              # pixels par bouquet
CELL = 0.36            # maille de regroupement des feuilles (m)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=SRC)
src = [o for o in scene.objects if o.type == 'MESH'][0]
mw = src.matrix_world.copy(); src.parent = None; src.data.transform(mw); src.matrix_world = Matrix.Identity(4)
for o in [o for o in scene.objects if o.type != 'MESH']:
    bpy.data.objects.remove(o)

# séparation par matériau : tronc / feuilles / rameaux
bpy.context.view_layer.objects.active = src
src.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.separate(type='MATERIAL')
bpy.ops.object.mode_set(mode='OBJECT')
parts = {}
for o in scene.objects:
    if o.type != 'MESH':
        continue
    n = o.data.materials[0].name
    key = 'feuilles' if n.endswith('_leaves') else 'rameaux' if n.endswith('_branches') else 'tronc'
    o.name = 'src_' + key
    parts[key] = o
    log(key, len(o.data.polygons), 'faces')

def arr(me, attr, n, k):
    a = np.empty(n * k, dtype=np.float32 if attr != 'vertices' else np.int32)
    return a

def faces_tri(me):
    """Indices des sommets par triangle (le glTF importé est triangulé)."""
    n = len(me.polygons)
    tot = np.empty(n, dtype=np.int32); me.polygons.foreach_get('loop_total', tot)
    assert (tot == 3).all(), 'maillage non triangulé'
    lv = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', lv)
    return lv.reshape(-1, 3)

def islands(me):
    """Étiquette d'île par sommet (propagation du minimum, numpy)."""
    f = faces_tri(me)
    lab = np.arange(len(me.vertices), dtype=np.int32)
    for it in range(200):
        fl = lab[f].min(axis=1)
        before = lab.copy()
        for k in range(3):
            np.minimum.at(lab, f[:, k], fl)
        lab = lab[lab]                 # compression de chemin
        if (lab == before).all():
            break
    return lab, f

def coords(me):
    co = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)

# ------------------------------------------------------------- centres des feuilles (une île = une feuille)
leaf = parts['feuilles'].data
lab, lf = islands(leaf)
co = coords(leaf)
uniq, inv = np.unique(lab, return_inverse=True)
cnt = np.bincount(inv).astype(np.float32)
centers = np.stack([np.bincount(inv, weights=co[:, k]) / cnt for k in range(3)], axis=1)
log('feuilles :', len(uniq))
# attribut « centre de feuille » par sommet (pour la sélection des bouquets dans le shader de rendu)
ic = centers[inv]
att = leaf.attributes.new('ic', 'FLOAT_VECTOR', 'POINT'); att.data.foreach_set('vector', ic.ravel())
rm = parts['rameaux'].data
att = rm.attributes.new('ic', 'FLOAT_VECTOR', 'POINT'); att.data.foreach_set('vector', coords(rm).ravel())

lo, hi = centers.min(0), centers.max(0)
axis = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0))
log('couronne', lo.round(2), hi.round(2))

# ------------------------------------------------------------- rendu des bouquets (atlas)
def setup_render():
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = t; prefs.get_devices()
            ok = False
            for d in prefs.devices:
                d.use = d.type == t; ok = ok or d.use
            if ok:
                break
        except Exception:
            continue
    scene.cycles.device = 'GPU'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x = TPX; scene.render.resolution_y = TPX
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    w = bpy.data.worlds.new('Blanc'); scene.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = w.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (1, 1, 1, 1); bg.inputs['Strength'].default_value = 1.0
setup_render()

# lumière : ciel blanc uniforme + léger soleil zénithal, pour un modelé doux (les cartes sont ensuite
# éclairées par la cuisson de la scène ; le bouquet n'apporte que son ombrage propre)
sd = bpy.data.lights.new('Haut', 'SUN'); sd.energy = 1.2; sd.angle = math.radians(20)
so = bpy.data.objects.new('Haut', sd); scene.collection.objects.link(so)

center_sock = []
def mask_material(m, olive=True):
    """Matériau de rendu : base color d'origine (teintée olivier), masqué hors du bouquet pour la caméra."""
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    link = bsdf.inputs['Base Color'].links[0] if bsdf.inputs['Base Color'].links else None
    if olive and link:
        hsv = nt.nodes.new('ShaderNodeHueSaturation')
        hsv.inputs['Saturation'].default_value = 0.55
        hsv.inputs['Value'].default_value = 1.08
        hsv.inputs['Hue'].default_value = 0.51
        nt.links.new(link.from_socket, hsv.inputs['Color'])
        mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
        mul.inputs['Factor'].default_value = 1.0
        mul.inputs['B'].default_value = (0.9, 0.95, 0.9, 1)
        nt.links.new(hsv.outputs['Color'], mul.inputs['A'])
        nt.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Specular IOR Level'].default_value = 0.3
    attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'ic'
    c = nt.nodes.new('ShaderNodeCombineXYZ'); center_sock.append(c)
    dist = nt.nodes.new('ShaderNodeVectorMath'); dist.operation = 'DISTANCE'
    nt.links.new(attr.outputs['Vector'], dist.inputs[0]); nt.links.new(c.outputs['Vector'], dist.inputs[1])
    gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = TILE_M * 0.47
    nt.links.new(dist.outputs['Value'], gt.inputs[0])
    lp = nt.nodes.new('ShaderNodeLightPath')
    andn = nt.nodes.new('ShaderNodeMath'); andn.operation = 'MULTIPLY'
    nt.links.new(gt.outputs[0], andn.inputs[0]); nt.links.new(lp.outputs['Is Camera Ray'], andn.inputs[1])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(andn.outputs[0], mix.inputs['Fac'])
    nt.links.new(bsdf.outputs[0], mix.inputs[1]); nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])

mask_material(parts['feuilles'].data.materials[0], olive=True)
mask_material(parts['rameaux'].data.materials[0], olive=False)
parts['tronc'].hide_render = True       # le tronc reste visible dans l'arbre final, pas dans les bouquets

cam_d = bpy.data.cameras.new('Cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = TILE_M
cam = bpy.data.objects.new('Cam', cam_d); scene.collection.objects.link(cam); scene.camera = cam

# bouquets : cellules denses réparties dans la couronne (haut, flancs, bas)
cell = np.floor(centers / CELL).astype(np.int32)
keys, cinv, ccnt = np.unique(cell, axis=0, return_inverse=True, return_counts=True)
cinv = cinv.ravel()
cmean = np.stack([np.bincount(cinv, weights=centers[:, k]) / ccnt for k in range(3)], axis=1)
log('cellules', len(keys), 'denses', int((ccnt >= 12).sum()))

def outward(p):
    d = Vector((p[0] - axis.x, p[1] - axis.y, 0))
    if d.length < 1e-3:
        d = Vector((1, 0, 0))
    d.normalize()
    return d

nt_tiles = TILES[0] * TILES[1]
order = np.argsort(-ccnt)
picked = []
zs = np.linspace(lo[2] + 0.5, hi[2] - 0.3, nt_tiles)
for k, zt in enumerate(zs):
    # cellule la plus dense proche de la hauteur visée, éloignée des bouquets déjà choisis
    best, bs = None, -1
    for i in order[:600]:
        p = cmean[i]
        if abs(p[2] - zt) > 0.45:
            continue
        if any(np.linalg.norm(p - q) < 0.9 for q in picked):
            continue
        r = math.hypot(p[0] - axis.x, p[1] - axis.y)
        s = ccnt[i] * (0.6 + r)      # privilégie l'extérieur de la couronne (feuillage vu de dehors)
        if s > bs:
            best, bs = i, s
    picked.append(cmean[best])

atlas = np.zeros((TPX * TILES[1], TPX * TILES[0], 4), dtype=np.float32)
tmp = os.path.join(bpy.app.tempdir, 'bouquet.png')
for k, p in enumerate(picked):
    P = Vector(p.tolist())
    d = outward(p)
    if k == nt_tiles - 1:
        d = (d + Vector((0, 0, 1.2))).normalized()          # un bouquet vu de dessus
    elif k == 0:
        d = (d + Vector((0, 0, -0.6))).normalized()         # un bouquet vu de dessous
    cam.location = P + d * 6.0
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Z').to_euler()
    cam_d.clip_start = 5.0; cam_d.clip_end = 7.0
    so.rotation_euler = (Vector((0.2, 0.1, -1))).to_track_quat('-Z', 'Y').to_euler()
    for c in center_sock:
        c.inputs[0].default_value, c.inputs[1].default_value, c.inputs[2].default_value = P.x, P.y, P.z
    scene.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp)
    px = np.empty(TPX * TPX * 4, dtype=np.float32); im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    px = px.reshape(TPX, TPX, 4)
    # nettoyage : disque utile du bouquet, sans les points isolés du débruitage
    yy, xx = np.mgrid[0:TPX, 0:TPX]
    rr = np.hypot(xx - TPX / 2 + 0.5, yy - TPX / 2 + 0.5) / (TPX / 2)
    px[..., 3] *= np.clip((0.99 - rr) / 0.05, 0, 1)
    lum = px[..., :3].mean(-1) / np.maximum(px[..., 3], 1e-3)
    px[..., 3] = np.where((px[..., 3] < 0.6) & (lum < 0.08), 0, px[..., 3])
    tx, ty = k % TILES[0], k // TILES[0]
    atlas[ty * TPX:(ty + 1) * TPX, tx * TPX:(tx + 1) * TPX] = px
    log('bouquet', k, 'h', round(P.z, 2), 'couverture', round(float((px[..., 3] > 0.5).mean()), 2))

# fond des pixels transparents : couleur moyenne du feuillage (évite les liserés au filtrage)
a = atlas[..., 3:4]
mean = (atlas[..., :3] * a).sum((0, 1)) / max(a.sum(), 1)
atlas[..., :3] = np.where(a > 0.02, atlas[..., :3] / np.maximum(a, 1e-3) * np.minimum(a * 4, 1) + mean * (1 - np.minimum(a * 4, 1)), mean)
atlas = np.clip(atlas, 0, 1)
img = bpy.data.images.new('olivier_bouquets', atlas.shape[1], atlas.shape[0], alpha=True)
img.pixels.foreach_set(atlas.ravel())
img.filepath_raw = ATLAS; img.file_format = 'PNG'; img.save()
log('atlas écrit', ATLAS)

# ------------------------------------------------------------- cartes de feuillage
img = bpy.data.images.load(ATLAS, check_existing=True)
mat = bpy.data.materials.new('Feuilles_Olivier_Scan')
try:
    mat.use_nodes = True
except Exception:
    pass
nt = mat.node_tree
bsdf = nt.nodes.get('Principled BSDF')
tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img
nt.links.new(tx.outputs['Color'], bsdf.inputs['Base Color'])
gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5
nt.links.new(tx.outputs['Alpha'], gt.inputs[0]); nt.links.new(gt.outputs[0], bsdf.inputs['Alpha'])
bsdf.inputs['Roughness'].default_value = 0.7

bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
dense = np.where(ccnt >= 6)[0]
ncard = 0
for i in dense:
    p = Vector(cmean[i].tolist())
    n = 1 if ccnt[i] < 30 else 2
    for j in range(n):
        d = outward(cmean[i])
        yaw = math.atan2(d.y, d.x) + math.pi / 2 + R.uniform(-0.6, 0.6) + (math.pi / 2 if j else 0)
        pitch = R.uniform(-0.75, 0.75)
        if p.z > hi[2] - 0.6 and R.random() < 0.5:
            pitch = R.uniform(1.0, 1.4)                       # cartes presque horizontales au sommet
        s = TILE_M * R.uniform(0.85, 1.12)
        m3 = (Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(pitch, 3, 'X') @ Matrix.Rotation(R.uniform(-0.5, 0.5), 3, 'Y'))
        off = Vector((R.gauss(0, 0.06), R.gauss(0, 0.06), R.gauss(0, 0.05)))
        vs = [bm.verts.new(p + off + m3 @ Vector((x * s / 2, 0, z * s / 2))) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = bm.faces.new(vs)
        t = R.randrange(nt_tiles); txi, tyi = t % TILES[0], t // TILES[0]
        flip = R.random() < 0.5
        for loop, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            if flip:
                u = 1 - u
            loop[uvl].uv = ((txi + u) / TILES[0], 1 - (tyi + 1 - v) / TILES[1])
        ncard += 1
me = bpy.data.meshes.new('Olivier_Feuillage'); bm.to_mesh(me); bm.free()
me.materials.append(mat)
fol = bpy.data.objects.new('Olivier_Feuillage', me); scene.collection.objects.link(fol)
log('cartes', ncard)

# ------------------------------------------------------------- tronc et rameaux décimés
def decimate(o, ratio):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = ratio; md.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
    log('décimé', o.name, len(o.data.polygons))

trunk = parts['tronc']; trunk.name = 'Olivier_Tronc'; trunk.hide_render = False
decimate(trunk, 0.2)
# rameaux : on ne garde que les îles les plus épaisses (les fines brindilles sont dans les bouquets)
rlab, rf = islands(rm)
rco = coords(rm)
ru, rinv = np.unique(rlab, return_inverse=True)
rcnt = np.bincount(rinv)
ext = np.stack([np.bincount(rinv, weights=rco[:, k]) for k in range(3)], 1)
mn = np.full((len(ru), 3), 1e9, np.float32); mx = np.full((len(ru), 3), -1e9, np.float32)
np.minimum.at(mn, rinv, rco); np.maximum.at(mx, rinv, rco)
size = np.linalg.norm(mx - mn, axis=1)
keep_isl = size > 0.55
log('rameaux îles', len(ru), 'gardées', int(keep_isl.sum()))
keep_v = keep_isl[rinv]
bm = bmesh.new(); bm.from_mesh(rm)
bm.verts.ensure_lookup_table()
dead = [v for v in bm.verts if not keep_v[v.index]]
bmesh.ops.delete(bm, geom=dead, context='VERTS')
bm.to_mesh(rm); bm.free()
br = parts['rameaux']; br.name = 'Olivier_Branches'
decimate(br, 0.12)
for o in (trunk, br):
    for m in o.data.materials:
        # matériaux de sortie : couleur seule (la cuisson de la scène fournit la lumière)
        pass
bpy.data.objects.remove(parts['feuilles'])
for o in (trunk, br, fol):
    for a in [a for a in o.data.attributes if a.name == 'ic']:
        o.data.attributes.remove(a)

if APERCU:
    # aperçu : arbre seul, ciel blanc + soleil
    for c in center_sock:
        c.inputs[0].default_value = 1e5
    cam_d.type = 'PERSP'; cam_d.lens = 35; cam_d.clip_start = 0.1; cam_d.clip_end = 100
    scene.render.film_transparent = False
    scene.render.resolution_x = 900; scene.render.resolution_y = 900
    scene.view_settings.view_transform = 'AgX'
    so.rotation_euler = (Vector((-0.5, 0.6, -0.6))).to_track_quat('-Z', 'Y').to_euler(); sd.energy = 3.5
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.65, 0.8, 1)
    for k, (eye, name) in enumerate([((7.5, -7.5, 2.4), 'a'), ((0.5, -2.2, 0.6), 'b')]):
        cam.location = eye
        cam.rotation_euler = (Vector((axis.x, axis.y, 2.6 if k == 0 else 3.2)) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(HERE, 'rendus', f'arbre_apercu_{name}.png')
        bpy.ops.render.render(write_still=True)
    log('aperçus rendus')

bpy.data.objects.remove(cam); bpy.data.objects.remove(so)
ntri = sum(len(o.data.polygons) for o in (trunk, br, fol))
log('arbre final triangles ~', ntri)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
log('OK', OUT)
