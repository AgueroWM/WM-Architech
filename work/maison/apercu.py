# Rendus de contrôle Cycles depuis les points de vue « Vue_* ».
# blender -b maison_patio.blend --python apercu.py -- <dossier_sortie> [vue1 vue2 ...] [--samples N] [--w W --h H]
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eclairage
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out = argv[0]
opts = {'samples': 96, 'w': 1280, 'h': 720, 'lens': 0}
names = []
i = 1
while i < len(argv):
    if argv[i].startswith('--'):
        opts[argv[i][2:]] = float(argv[i + 1]); i += 2
    else:
        names.append(argv[i]); i += 1
scene = bpy.context.scene
eclairage.setup(scene, sky_strength=opts.get("sky", 1.0), sun_strength=opts.get("sun", 4.0))
scene.view_settings.exposure = opts.get("ev", 0.0)
eclairage.cycles_gpu(scene, int(opts['samples']))
scene.cycles.use_denoising = True
scene.render.resolution_x = int(opts['w']); scene.render.resolution_y = int(opts['h'])
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 90
cam_data = bpy.data.cameras.new('Cam')
cam = bpy.data.objects.new('Cam', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
os.makedirs(out, exist_ok=True)
names = names or [o.name[4:] for o in bpy.data.objects if o.name.startswith('Vue_')]
for n in names:
    e = bpy.data.objects['Vue_' + n]
    eye = e.matrix_world.translation.copy()
    tgt = bpy.data.objects['Cible_' + n].matrix_world.translation.copy()
    cam.location = eye
    cam.rotation_euler = (tgt - eye).to_track_quat('-Z', 'Y').to_euler()
    interior = n not in ('Ensemble', 'Facade_Entree')
    cam_data.lens = opts['lens'] or (20 if interior else 32)
    cam_data.clip_start = 0.05
    scene.render.filepath = os.path.join(out, f'{n}.jpg')
    bpy.ops.render.render(write_still=True)
    print('RENDU', n)
