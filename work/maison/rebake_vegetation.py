# Recuit uniquement la végétation (couleurs de sommets) dans maison_patio_cuit.blend, puis ré-exporte le GLB.
# blender -b maison_patio_cuit.blend --python rebake_vegetation.py -- <dossier_export> [--samples N]
import bpy, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eclairage, vegetation_bake

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else 'export')
samples = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 128
scene = bpy.context.scene
eclairage.setup(scene)
eclairage.cycles_gpu(scene, samples)
scene.cycles.use_adaptive_sampling = False
if '--cpu' in argv:
    scene.cycles.device = 'CPU'
meta = json.load(open(os.path.join(OUT, 'maison.json')))
veg = [o for o in scene.objects if o.type == 'MESH' and o.get('vertex_bake')]
glass = [o for o in scene.objects if o.type == 'MESH' and o.name.endswith('_Verre')]
for o in glass:
    o.hide_render = True

def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

vals = vegetation_bake.bake(veg, select_only)
vegetation_bake.write(veg, vals, meta['K'])
for o in glass:
    o.hide_render = False
print('VEGETATION', {k: [round(float(x), 3) for x in v[:, :3].mean(axis=0)] for k, v in list(vals.items())[:4]})
bpy.ops.wm.save_mainfile()
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'maison-patio-brut.glb'), export_format='GLB',
                          export_texcoords=True, export_normals=True, export_tangents=False,
                          export_materials='EXPORT', export_image_format='WEBP', export_image_quality=88,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                          export_extras=True, export_cameras=False, export_lights=False, export_yup=True, export_apply=False)
print('EXPORT OK')
