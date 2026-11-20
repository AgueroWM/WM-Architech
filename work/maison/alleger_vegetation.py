# Allège la végétation dans maison_patio_cuit.blend (sans toucher aux lightmaps) :
# petits oliviers : moitié des cartes de feuillage, troncs simplifiés ; grand olivier : tronc simplifié.
# blender -b maison_patio_cuit.blend --python alleger_vegetation.py
import bpy, bmesh, random

r = random.Random(3)
def thin_cards(o, keep):
    bm = bmesh.new(); bm.from_mesh(o.data)
    dead = [f for f in bm.faces if r.random() > keep]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(o.data); bm.free()

def decimate(o, ratio):
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio
    bpy.context.view_layer.objects.active = o
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_apply(modifier=m.name)

before = sum(len(o.data.vertices) for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Olivier'))
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.name.startswith('Olivier'):
        continue
    small = not o.name.startswith('Olivier_Patio')
    if o.name.endswith('_Feuillage') and small:
        thin_cards(o, 0.5)
    elif o.name.endswith('_Tronc'):
        decimate(o, 0.4 if small else 0.6)
after = sum(len(o.data.vertices) for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Olivier'))
print('ALLEGEMENT sommets oliviers', before, '->', after)
bpy.ops.wm.save_mainfile()
