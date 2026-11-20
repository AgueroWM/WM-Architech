# Cuisson de la lumière de la végétation dans les couleurs de sommets.
# Les cartes de feuillage ont des zones transparentes noires : Cycles divise la lumière par la couleur
# de surface, ce qui donnerait 0. On cuit donc avec une couleur neutre, en gardant la transparence
# uniquement pour les rayons d'ombre (les feuilles projettent toujours des ombres découpées).
import bpy
import numpy as np

def _bake_material(m):
    """Matériau de cuisson sans texture (les textures ne sont pas évaluables aux sommets) :
    gris neutre, et pour les cartes une opacité partielle vue par les seuls rayons d'ombre."""
    card = any(n.type == 'MATH' and n.operation == 'GREATER_THAN' for n in m.node_tree.nodes)
    c = bpy.data.materials.new(m.name + '__cuisson')
    try:
        c.use_nodes = True
    except Exception:
        pass
    # Diffus blanc (+ translucide pour les cartes : une feuille vue de dos reste éclairée).
    # En passe COMBINED, une surface blanche renvoie directement la lumière reçue / pi,
    # soit la même échelle que la passe DIFFUSE sans couleur des lightmaps.
    nt = c.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    dif = nt.nodes.new('ShaderNodeBsdfDiffuse'); dif.inputs['Color'].default_value = (1, 1, 1, 1)
    shader = dif.outputs[0]
    if card:
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); tr.inputs['Color'].default_value = (0.85, 0.85, 0.85, 1)
        add = nt.nodes.new('ShaderNodeAddShader')
        nt.links.new(dif.outputs[0], add.inputs[0]); nt.links.new(tr.outputs[0], add.inputs[1])
        # rayons d'ombre : feuillage à moitié ajouré (ombres tachetées), surface elle-même opaque
        lp = nt.nodes.new('ShaderNodeLightPath')
        fac = nt.nodes.new('ShaderNodeMath'); fac.operation = 'MULTIPLY'; fac.inputs[1].default_value = 0.55
        tp = nt.nodes.new('ShaderNodeBsdfTransparent')
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(lp.outputs['Is Shadow Ray'], fac.inputs[0])
        nt.links.new(fac.outputs[0], mix.inputs['Fac'])
        nt.links.new(add.outputs[0], mix.inputs[1]); nt.links.new(tp.outputs[0], mix.inputs[2])
        shader = mix.outputs[0]
    nt.links.new(shader, out.inputs['Surface'])
    return c

def bake(vegetation, select_only):
    """Retourne {nom_objet: tableau (n, 4)} des valeurs cuites (non normalisées)."""
    originals, temps = {}, {}
    for o in vegetation:
        me = o.data
        originals[o.name] = [me.materials[i] for i in range(len(me.materials))]
        for i, m in enumerate(originals[o.name]):
            if m is None:
                continue
            if m.name not in temps:
                temps[m.name] = _bake_material(m)
            me.materials[i] = temps[m.name]
        ca = me.color_attributes.get('Lumiere') or me.color_attributes.new('Lumiere', 'FLOAT_COLOR', 'POINT')
        me.color_attributes.active_color = ca
    select_only(vegetation)
    bpy.ops.object.bake(type='COMBINED', target='VERTEX_COLORS')
    vals = {}
    for o in vegetation:
        ca = o.data.color_attributes['Lumiere']
        v = np.empty(len(ca.data) * 4, dtype=np.float32)
        ca.data.foreach_get('color', v)
        vals[o.name] = v.reshape(-1, 4)
        for i, m in enumerate(originals[o.name]):
            o.data.materials[i] = m
    for m in temps.values():
        bpy.data.materials.remove(m)
    return vals

def write(vegetation, vals, K):
    for o in vegetation:
        if o.name in vals:
            v = vals[o.name].copy()
            v[:, :3] = np.clip(v[:, :3] / K, 0, 1)
            v[:, 3] = 1
            o.data.color_attributes['Lumiere'].data.foreach_set('color', v.ravel())
