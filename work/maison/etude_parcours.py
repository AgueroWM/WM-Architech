"""Rendus de direction créative, indépendants du site. À lancer sur maison_patio.blend."""
from pathlib import Path
import sys
import bpy

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import eclairage

project = here.parents[1]
out = project / "outputs" / "direction-parcours"
out.mkdir(exist_ok=True)
scene = bpy.context.scene
eclairage.setup(scene, sky_strength=0.15, sun_strength=5.4)
eclairage.cycles_gpu(scene, 32)
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 94
scene.render.film_transparent = False

# Le paysage du site sert de toile lointaine. Le ciel physique continue d'éclairer la maison.
nodes = scene.world.node_tree.nodes
links = scene.world.node_tree.links
output = next(n for n in nodes if n.type == 'OUTPUT_WORLD')
sky = output.inputs['Surface'].links[0].from_node
env = nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(str(project / "outputs/site-local/public/assets/lake-sky.jpg"))
background = nodes.new('ShaderNodeBackground')
background.inputs['Strength'].default_value = 0.95
links.new(env.outputs['Color'], background.inputs['Color'])
ray = nodes.new('ShaderNodeLightPath')
visible = nodes.new('ShaderNodeMath')
visible.operation = 'MAXIMUM'
links.new(ray.outputs['Is Camera Ray'], visible.inputs[0])
links.new(ray.outputs['Is Transmission Ray'], visible.inputs[1])
mix = nodes.new('ShaderNodeMixShader')
links.new(visible.outputs[0], mix.inputs[0])
links.new(sky.outputs[0], mix.inputs[1])
links.new(background.outputs[0], mix.inputs[2])
links.new(mix.outputs[0], output.inputs['Surface'])

data = bpy.data.cameras.new('Etude')
camera = bpy.data.objects.new('Etude', data)
scene.collection.objects.link(camera)
scene.camera = camera
data.clip_start = 0.04

def render(name, width, height):
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.filepath = str(out / (name + '.jpg'))
    bpy.ops.render.render(write_still=True)

patio_only = '--patio' in sys.argv
station = 'Patio' if patio_only else 'Depuis_Le_Sejour'
eye = bpy.data.objects['Vue_' + station].matrix_world.translation.copy()
target = bpy.data.objects['Cible_' + station].matrix_world.translation.copy()
camera.location = eye
# Horizontaliser le regard est essentiel pour tourner la tête dans le panorama.
target.z = eye.z
camera.rotation_euler = (target - eye).to_track_quat('-Z', 'Y').to_euler()
data.type = 'PANO'
data.panorama_type = 'EQUIRECTANGULAR'
if patio_only:
    render('patio-360', 3072, 1536)
    sys.exit(0)
plan_only = '--plan' in sys.argv
if not plan_only:
    render('sejour-360', 3072, 1536)
data.type = 'PERSP'
data.lens = 24
if not plan_only:
    render('sejour-vers-patio', 1400, 840)

data.type = 'ORTHO'
data.ortho_scale = 23
camera.location = (0, -0.15, 24)
camera.rotation_euler = (0, 0, 0)
for obj in bpy.data.objects['Toiture'].children_recursive:
    obj.hide_render = True
for obj in bpy.data.objects['Eclairage'].children_recursive:
    if obj.type == 'MESH':
        obj.hide_render = True
for obj in scene.objects:
    if obj.type == 'MESH' and (obj.name.startswith('Olivier_') or 'Rideau' in obj.name):
        obj.hide_render = True
links.remove(background.inputs['Color'].links[0])
background.inputs['Color'].default_value = (0.78, 0.75, 0.68, 1)
render('plan-meuble', 1500, 1260)
