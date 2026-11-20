# Rendus Cycles pour le site : panoramas 360° (visite), course du soleil, maquette blanche / rendu, vignettes.
# blender -b maison_patio.blend --python rendus_site.py -- <dossier_sortie> [panos] [soleil] [comparaison] [vignettes]
#   --samples N  --scale F (réduit les définitions pour un test)
import bpy, sys, os, math, json, time
T0 = time.time()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eclairage
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
jobs = [a for a in argv[1:] if not a.startswith('--') and not a.replace('.', '').isdigit()]
opt = {'samples': 0, 'scale': 1.0}
for i, a in enumerate(argv):
    if a.startswith('--'):
        opt[a[2:]] = float(argv[i + 1])
jobs = jobs or ['panos', 'soleil', 'comparaison', 'vignettes']
scene = bpy.context.scene
sun = eclairage.setup(scene)
eclairage.cycles_gpu(scene, 128)
scene.cycles.use_denoising = True
try:
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception:
    pass
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 88
scene.render.resolution_percentage = 100
cam_d = bpy.data.cameras.new('CamSite'); cam = bpy.data.objects.new('CamSite', cam_d)
scene.collection.objects.link(cam); scene.camera = cam
cam_d.clip_start = 0.05

def render(path, w, h, samples):
    scene.render.resolution_x = int(w * opt['scale']); scene.render.resolution_y = int(h * opt['scale'])
    scene.cycles.samples = int(opt['samples'] or samples)
    scene.render.filepath = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print('RENDU', os.path.basename(path), round(time.time() - T0), 's', flush=True)

def look(eye, tgt, lens=24):
    cam_d.type = 'PERSP'; cam_d.lens = lens
    cam.location = Vector(eye)
    cam.rotation_euler = (Vector(tgt) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()

def set_sun(azim_deg, elev_deg, strength=4.0, sky=1.0):
    eclairage.SUN_AZIM = math.radians(azim_deg); eclairage.SUN_ELEV = math.radians(elev_deg)
    eclairage.setup(scene, sky_strength=sky, sun_strength=strength)
    low = max(0.0, min(1.0, (25 - elev_deg) / 22))
    bpy.data.lights['Soleil'].color = (1.0, 0.9 - 0.22 * low, 0.78 - 0.38 * low)

# ------------------------------------------------------------------ panoramas de la visite
STATIONS = {
    # id: (oeil en repère Blender, exposition EV)
    'seuil':   ((-1.4, -4.7, 1.55), 0.0),
    'patio':   ((0.4, -4.4, 1.55), 0.0),
    'entree':  ((-4.4, 0.1, 1.55), 0.7),
    'sejour':  ((-2.6, 2.7, 1.55), 0.55),
    'repas':   ((3.0, 2.6, 1.55), 0.55),
    'chambre': ((-5.0, -3.7, 1.55), 0.7),
}
if 'panos' in jobs:
    cam_d.type = 'PANO'
    try:
        cam_d.panorama_type = 'EQUIRECTANGULAR'
    except Exception:
        cam_d.cycles.panorama_type = 'EQUIRECTANGULAR'
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)   # centre de l'image = +x (est), comme env_patio
    meta = {}
    seules = [x for x in os.environ.get('STATIONS', '').split(',') if x]   # ex. STATIONS=seuil
    for k, (eye, ev) in STATIONS.items():
        if seules and k not in seules:
            continue
        cam.location = eye
        scene.view_settings.exposure = ev
        render(os.path.join(OUT, 'visite', k + '.jpg'), 3072, 1536, 96)
        meta[k] = {'oeil': [eye[0], eye[2], -eye[1]]}
    if not seules:
        json.dump(meta, open(os.path.join(OUT, 'visite', 'stations.json'), 'w'), indent=1)
    scene.view_settings.exposure = 0.0

# ------------------------------------------------------------------ course du soleil (vue aérienne)
if 'soleil' in jobs:
    look((17.5, -21.0, 13.5), (0.8, 0.2, 0.0), lens=30)
    for i, h in enumerate([8 + k for k in range(13)]):
        az = 10 - (h - 8) * 215 / 12
        el = max(3.0, 66 * math.sin(math.pi * (h - 6.0) / 15.2))
        strength = 4.0 * min(1.0, 0.35 + el / 30)
        set_sun(az, el, strength=strength, sky=0.55 + 0.45 * min(1, el / 35))
        render(os.path.join(OUT, 'soleil', f'{i:02d}.jpg'), 1600, 900, 32)
    set_sun(292, 27)

# ------------------------------------------------------------------ maquette blanche / rendu final
if 'comparaison' in jobs:
    look((-2.3, 5.2, 1.3), (4.0, -4.0, 1.5), lens=20)
    scene.view_settings.exposure = 0.5
    render(os.path.join(OUT, 'matiere', 'rendu.jpg'), 1920, 1080, 96)
    clay = bpy.data.materials.new('Argile')
    clay.use_nodes = True
    bs = clay.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.8, 0.78, 0.74, 1); bs.inputs['Roughness'].default_value = 0.85
    keep = ('Verre', 'Ampoule', 'Abat_Jour', 'Rideau')
    saved = []
    for o in scene.objects:
        if o.type != 'MESH':
            continue
        for s in o.material_slots:
            if s.material and not s.material.name.startswith(keep):
                saved.append((s, s.material)); s.material = clay
    render(os.path.join(OUT, 'matiere', 'blanc.jpg'), 1920, 1080, 64)
    for s, m in saved:
        s.material = m
    scene.view_settings.exposure = 0.0

# ------------------------------------------------------------------ vignettes (« Pour qui »)
if 'vignettes' in jobs:
    look((-6.0, -16.5, 1.65), (-1.8, -6.8, 1.7), lens=30)
    render(os.path.join(OUT, 'matiere', 'projet.jpg'), 1600, 1200, 64)
    look((20, -22, 15), (0.5, 0, 0.5), lens=35)
    render(os.path.join(OUT, 'matiere', 'aerien.jpg'), 1200, 900, 48)
print('RENDUS OK')
