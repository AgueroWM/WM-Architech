# Cuisson de la lumière (lightmaps + couleurs de sommets pour la végétation) et export GLB.
# blender -b maison_patio.blend --python bake_export.py -- <dossier_sortie> [--samples N] [--size N]
import bpy, sys, os, math, json, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eclairage

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'export')
opts = {'samples': 384, 'size': 2048, 'only': ''}
i = 1
while i < len(argv):
    k = argv[i][2:]; v = argv[i + 1]
    opts[k] = v if k == 'only' else float(v); i += 2
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)
scene = bpy.context.scene
eclairage.setup(scene)
eclairage.cycles_gpu(scene, int(opts['samples']))
scene.cycles.use_adaptive_sampling = False
scene.render.bake.margin = 6
scene.render.bake.margin_type = 'EXTEND'
t0 = time.time()
log = lambda *a: print(f'[{time.time() - t0:6.1f}s]', *a, flush=True)

S_ = int(opts['size'])
SIZES = {'lm_sols': S_, 'lm_murs': S_, 'lm_toit': S_ * 3 // 4, 'lm_mobilier': S_ // 2, 'lm_socle': S_ // 2}
# objets réservés aux rendus Cycles (trop lourds pour le temps réel) : ni cuits, ni exportés
for o in [o for o in scene.objects if o.get('rendu_seulement')]:
    bpy.data.objects.remove(o)
meshes = [o for o in scene.objects if o.type == 'MESH']
atlases = {}
for o in meshes:
    if 'lightmap' in o.keys():
        atlases.setdefault(o['lightmap'], []).append(o)
vegetation = [o for o in meshes if o.get('vertex_bake')]
glass = [o for o in meshes if o.name.endswith('_Verre')]
for o in glass:
    o.hide_render = True
log('atlas', {k: len(v) for k, v in atlases.items()}, 'végétation', len(vegetation))

def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

# ------------------------------------------------ UV de lightmap (2e canal), empaquetées par atlas
for name, objs in atlases.items():
    for o in objs:
        me = o.data
        if 'Lightmap' not in me.uv_layers:
            me.uv_layers.new(name='Lightmap')
        me.uv_layers['UVMap'].active_render = True
        me.uv_layers.active = me.uv_layers['Lightmap']
    select_only(objs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=3.0 / SIZES[name])
    bpy.ops.object.mode_set(mode='OBJECT')
    log('UV', name)

# ------------------------------------------------ cuisson des atlas
def bake_nodes(objs, image):
    added = []
    for o in objs:
        for slot in o.material_slots:
            m = slot.material
            if not m:
                continue
            nt = m.node_tree
            n = nt.nodes.get('__bake__')
            if not n:
                n = nt.nodes.new('ShaderNodeTexImage'); n.name = '__bake__'
                added.append((m, n))
            n.image = image
            for x in nt.nodes:
                x.select = False
            n.select = True
            nt.nodes.active = n
    return added

# cuisson reprenable : chaque atlas cuit est gardé dans OUT/_cache (à vider si la géométrie change)
CACHE = os.path.join(OUT, '_cache')
os.makedirs(CACHE, exist_ok=True)
raw = {}
for name, objs in atlases.items():
    if opts['only'] and name not in opts['only'].split(','):
        continue
    s = SIZES[name]
    cache = os.path.join(CACHE, f'{name}_{s}_{int(opts["samples"])}.npy')
    if os.path.exists(cache):
        raw[name] = np.load(cache)
        log('repris du cache', name)
        continue
    im = bpy.data.images.new(name + '_raw', s, s, alpha=True, float_buffer=True)
    im.generated_color = (0, 0, 0, 0)
    bake_nodes(objs, im)
    select_only(objs)
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, uv_layer='Lightmap', target='IMAGE_TEXTURES',
                        margin=6, margin_type='EXTEND', use_clear=True)
    px = np.empty(s * s * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    raw[name] = px.reshape(s, s, 4)
    np.save(cache, raw[name])
    log('cuit', name)

# ------------------------------------------------ débruitage (OIDN via le compositeur), sinon flou léger
def denoise(arr):
    s = arr.shape[0]
    src = bpy.data.images.new('__dn_src', s, s, alpha=True, float_buffer=True)
    src.pixels.foreach_set(arr.ravel())
    try:
        ng = bpy.data.node_groups.new('__dn', 'CompositorNodeTree')
        ni = ng.nodes.new('CompositorNodeImage'); ni.image = src
        nd = ng.nodes.new('CompositorNodeDenoise')
        for prop, val in (('use_hdr', True), ('prefilter', 'ACCURATE')):
            try: setattr(nd, prop, val)
            except Exception: pass
        out = ng.nodes.new('NodeGroupOutput')
        ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        ng.links.new(ni.outputs['Image'], nd.inputs['Image'])
        ng.links.new(nd.outputs['Image'], out.inputs[0])
        scene.compositing_node_group = ng
        eng = scene.render.engine
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.render.resolution_x = s; scene.render.resolution_y = s; scene.render.resolution_percentage = 100
        scene.render.use_compositing = True
        bpy.ops.render.render()
        path = os.path.join(bpy.app.tempdir, '__dn.exr')
        scene.render.image_settings.file_format = 'OPEN_EXR'
        scene.render.image_settings.color_depth = '32'
        bpy.data.images['Render Result'].save_render(path)
        scene.render.engine = eng
        res = bpy.data.images.load(path)
        out_px = np.empty(s * s * 4, dtype=np.float32)
        res.pixels.foreach_get(out_px)
        out_px = out_px.reshape(s, s, 4)
        out_px[..., 3] = arr[..., 3]
        bpy.data.images.remove(res)
        scene.compositing_node_group = None
        log('débruité OIDN')
        return out_px
    except Exception as e:
        log('OIDN indisponible :', e)
        k = np.array([1, 4, 6, 4, 1], np.float32); k /= k.sum()
        o = arr.copy()
        for ax in (0, 1):
            o = sum(np.roll(o, j - 2, axis=ax) * k[j] for j in range(5))
        o[..., 3] = arr[..., 3]
        return o
    finally:
        bpy.data.images.remove(src)

for name in list(raw):
    raw[name] = denoise(raw[name])

# ------------------------------------------------ couleurs de sommets (végétation) : même cuisson, cible sommets
import vegetation_bake
veg_vals = {}
if vegetation and not opts['only']:
    vcache = os.path.join(CACHE, f'vegetation_{int(opts["samples"])}.npz')
    if os.path.exists(vcache):
        z = np.load(vcache)
        veg_vals = {k: z[k] for k in z.files}
        log('végétation reprise du cache')
    else:
        veg_vals = vegetation_bake.bake(vegetation, select_only)
        np.savez(vcache, **veg_vals)
        log('végétation cuite')

# ------------------------------------------------ normalisation commune + encodage sRGB 8 bits
lums = []
for name, a in raw.items():
    m = a[..., 3] > 0.5
    l = (a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722)[m]
    lums.append(l[::7])
K = float(np.percentile(np.concatenate(lums), 99.6)) if lums else 1.0
log('échelle K =', K)

def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)

for name, a in raw.items():
    s = a.shape[0]
    enc = np.ones_like(a)
    enc[..., :3] = srgb(a[..., :3] / K)
    im = bpy.data.images.new(name, s, s, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(enc.ravel())
    im.filepath_raw = os.path.join(OUT, name + '.png')
    im.file_format = 'PNG'
    im.save()
    log('écrit', name)

for o in vegetation:
    if o.name in veg_vals:
        v = veg_vals[o.name].copy()
        v[:, :3] = np.clip(v[:, :3] / K, 0, 1)
        v[:, 3] = 1
        o.data.color_attributes['Lumiere'].data.foreach_set('color', v.ravel())

# ------------------------------------------------ nettoyage des nœuds de cuisson, export
for m in bpy.data.materials:
    if m.node_tree and m.node_tree.nodes.get('__bake__'):
        m.node_tree.nodes.remove(m.node_tree.nodes['__bake__'])
for o in glass:
    o.hide_render = False
for img in list(bpy.data.images):
    if img.name.endswith('_raw'):
        bpy.data.images.remove(img)

# carte d'environnement (reflets) : panorama depuis le patio (l'eau est encore présente)
cam_d = bpy.data.cameras.new('Pano'); cam_d.type = 'PANO'
try:
    cam_d.panorama_type = 'EQUIRECTANGULAR'
except Exception:
    cam_d.cycles.panorama_type = 'EQUIRECTANGULAR'
cam = bpy.data.objects.new('Pano', cam_d); scene.collection.objects.link(cam)
cam.location = (2.0, -0.6, 1.6); cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
scene.camera = cam
scene.render.engine = 'CYCLES'
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.render.resolution_x = 1024; scene.render.resolution_y = 512
scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 90
scene.render.filepath = os.path.join(OUT, 'env_patio.jpg')
if not opts['only']:
    bpy.ops.render.render(write_still=True)
    log('environnement rendu')
    # ciel seul en 8k (fond du site : bande d'horizon découpée ensuite par encode-images.mjs)
    cachés = [o for o in scene.objects if not o.hide_render]
    for o in cachés:
        o.hide_render = True
    for n in scene.world.node_tree.nodes:
        if n.type == 'TEX_ENVIRONMENT' and os.path.exists(eclairage.HDRI_8K):
            n.image = bpy.data.images.load(eclairage.HDRI_8K, check_existing=True)
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    scene.render.image_settings.quality = 95
    scene.render.resolution_x = 8192; scene.render.resolution_y = 4096
    scene.render.filepath = os.path.join(OUT, 'ciel.jpg')
    bpy.ops.render.render(write_still=True)
    for o in cachés:
        o.hide_render = False
    log('ciel rendu')
bpy.data.objects.remove(cam)
# l'eau ne sert qu'à la cuisson et au reflet de l'environnement : le navigateur dessine la sienne
for o in [o for o in scene.objects if o.get('cuisson_seulement')]:
    bpy.data.objects.remove(o)

json.dump({'K': K, 'lightmaps': {k: SIZES[k] for k in raw}, 'soleil': list(eclairage.sun_vector()), 'eau': -0.42},
          open(os.path.join(OUT, 'maison.json'), 'w'), indent=2)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'maison_patio_cuit.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'maison-patio-brut.glb'), export_format='GLB',
                          export_texcoords=True, export_normals=True, export_tangents=False,
                          export_materials='EXPORT', export_image_format='WEBP', export_image_quality=88,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                          export_extras=True, export_cameras=False, export_lights=False, export_yup=True, export_apply=False)
log('EXPORT OK')
