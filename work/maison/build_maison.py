# Maison patio — construction procédurale dans Blender (5.x)
# Lancement : blender -b --factory-startup --python build_maison.py
# Produit : maison_patio.blend (non cuit). La cuisson de la lumière et l'export GLB sont dans bake_export.py.
#
# Repère Blender : x = est, y = nord, z = haut. Unités : mètres. Façade d'entrée au sud (y = -7).
# Plan :  aile ouest x[-9,-3] y[-7,7] (chambre, salle de bain, entrée, séjour)
#         aile nord  x[-3, 9] y[1.5,7] (séjour, salle à manger, cuisine)
#         annexe     x[ 6, 9] y[-7,-3.5] (bureau)
#         patio      x[-3, 9] y[-7,1.5] (olivier, galerie couverte)
import bpy, bmesh, math, random, os
import numpy as np
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, 'tex')
R = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

# ---------------------------------------------------------------- images & matériaux
def img(name, noncolor=False):
    path = os.path.join(TEX, name + '.png')
    im = bpy.data.images.get(name + '.png') or bpy.data.images.load(path, check_existing=True)
    if noncolor:
        im.colorspace_settings.name = 'Non-Color'
    return im

def tinted(src, dst, rgb, sat=1.0):
    """Crée une variante teintée d'une texture (multiplication dans l'espace sRGB)."""
    path = os.path.join(TEX, dst + '.png')
    if not os.path.exists(path):
        im = img(src)
        w, h = im.size
        px = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        if sat != 1.0:
            g = px[:, :3].mean(axis=1, keepdims=True)
            px[:, :3] = g + (px[:, :3] - g) * sat
        px[:, :3] *= np.array(rgb, dtype=np.float32)
        np.clip(px, 0, 1, out=px)
        out = bpy.data.images.new(dst, w, h)
        out.pixels.foreach_set(px.ravel())
        out.filepath_raw = path
        out.file_format = 'PNG'
        out.save()
        bpy.data.images.remove(out)
    return img(dst)

# Textures scannées CC0 (scans.mjs) : la toile de lin source est teinte, on la neutralise (sat=0) avant teinte.
tinted('platre_col', 'platre_chaud_col', (1.03, 0.99, 0.93), sat=0.5)
tinted('chene_col', 'chene_fonce_col', (0.62, 0.55, 0.5))
tinted('lin_col', 'lin_ecru_col', (1.12, 1.07, 0.98), sat=0.0)
tinted('lin_col', 'lin_sable_col', (1.02, 0.92, 0.78), sat=0.0)
tinted('lin_col', 'lin_taupe_col', (0.74, 0.67, 0.6), sat=0.0)
tinted('lin_col', 'laine_col', (1.08, 1.03, 0.94), sat=0.0)
tinted('lin_col', 'corde_col', (0.9, 0.76, 0.58), sat=0.0)
tinted('gravier_col', 'terre_col', (0.62, 0.55, 0.48))
tinted('enduit_col', 'roche_col', (0.92, 0.9, 0.86), sat=0.6)
tinted('enduit_col', 'beton_col', (0.86, 0.85, 0.83), sat=0.35)

TILE = {}   # matériau -> taille de répétition (m) pour la projection UV
MATS = {}

def principled(name, col=None, color=(0.8, 0.8, 0.8), nrm=None, ns=0.5, rgh=None, rough=0.8,
               metal=0.0, tile=1.0, alpha_from_tex=False, alpha=None, emission=None, estr=0.0,
               transmission=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'; uvn.location = (-900, 0)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    if col:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(col); t.location = (-600, 300)
        nt.links.new(uvn.outputs['UV'], t.inputs['Vector'])
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha_from_tex:
            gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5
            gt.location = (-300, 100)
            nt.links.new(t.outputs['Alpha'], gt.inputs[0])
            nt.links.new(gt.outputs['Value'], bsdf.inputs['Alpha'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    if rgh:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(rgh, True); t.location = (-600, 0)
        nt.links.new(uvn.outputs['UV'], t.inputs['Vector'])
        nt.links.new(t.outputs['Color'], bsdf.inputs['Roughness'])
    if nrm:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(nrm, True); t.location = (-600, -300)
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = ns; nm.location = (-300, -300)
        nt.links.new(uvn.outputs['UV'], t.inputs['Vector'])
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if alpha is not None:
        bsdf.inputs['Alpha'].default_value = alpha
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = estr
    if transmission:
        bsdf.inputs['Transmission Weight'].default_value = transmission
        bsdf.inputs['IOR'].default_value = 1.45
    if sheen:
        bsdf.inputs['Sheen Weight'].default_value = sheen
    TILE[name] = tile
    MATS[name] = m
    return m

principled('Pierre', 'pierre_col', nrm='pierre_nrm', ns=1.0, rgh='pierre_rgh', tile=2.1)
principled('Enduit', 'enduit_col', nrm='enduit_nrm', ns=0.8, rgh='enduit_rgh', tile=3.0)
principled('Enduit_Interieur', 'platre_chaud_col', nrm='platre_nrm', ns=0.4, rgh='platre_rgh', tile=2.0)
principled('Travertin', 'travertin_col', nrm='travertin_nrm', ns=0.6, rgh='travertin_rgh', tile=1.5)
principled('Travertin_Massif', 'travertin_col', nrm='travertin_nrm', ns=0.6, rgh='travertin_rgh', tile=1.0)
principled('Chene', 'chene_col', nrm='chene_nrm', ns=0.5, rgh='chene_rgh', tile=1.8)
principled('Chene_Fonce', 'chene_fonce_col', nrm='chene_nrm', ns=0.5, rgh='chene_rgh', tile=1.8)
principled('Lin', 'lin_ecru_col', nrm='lin_nrm', ns=0.8, rough=0.95, tile=0.27, sheen=0.4)
principled('Lin_Sable', 'lin_sable_col', nrm='lin_nrm', ns=0.8, rough=0.95, tile=0.27, sheen=0.4)
principled('Lin_Taupe', 'lin_taupe_col', nrm='lin_nrm', ns=0.8, rough=0.95, tile=0.27, sheen=0.4)
principled('Laine', 'laine_col', nrm='lin_nrm', ns=1.4, rough=1.0, tile=0.12)
principled('Corde', 'corde_col', nrm='lin_nrm', ns=1.5, rough=0.9, tile=0.1)
principled('Zinc', color=(0.075, 0.078, 0.082), rough=0.42, metal=0.55)
principled('Metal_Noir', color=(0.025, 0.025, 0.025), rough=0.35, metal=1.0)
principled('Laiton', color=(0.78, 0.6, 0.38), rough=0.28, metal=1.0)
principled('Verre', color=(0.95, 0.97, 0.97), rough=0.02, transmission=1.0)
principled('Miroir', color=(0.92, 0.92, 0.9), rough=0.02, metal=1.0)
principled('Rideau', 'lin_ecru_col', rough=1.0, tile=0.6, alpha=0.55)
principled('Ceramique', color=(0.83, 0.8, 0.74), nrm='terrecuite_nrm', ns=0.25, rough=0.55, tile=0.6)
principled('Ceramique_Sable', color=(0.66, 0.56, 0.44), nrm='terrecuite_nrm', ns=0.3, rough=0.7, tile=0.6)
principled('Ceramique_Sombre', color=(0.18, 0.16, 0.14), nrm='terrecuite_nrm', ns=0.3, rough=0.6, tile=0.6)
principled('Terre_Cuite', 'terrecuite_col', nrm='terrecuite_nrm', ns=0.5, rough=0.88, tile=1.0)
principled('Terrain', 'terrain_col', nrm='terrain_nrm', ns=1.0, rgh='terrain_rgh', tile=4.0)
principled('Gravier', 'gravier_col', nrm='gravier_nrm', ns=1.0, rgh='gravier_rgh', tile=2.1)
principled('Terre', 'terre_col', nrm='gravier_nrm', ns=0.8, rough=1.0, tile=1.2)
principled('Roche', 'roche_col', nrm='pierre_nrm', ns=0.8, rough=0.9, tile=0.9)
principled('Beton', 'beton_col', nrm='enduit_nrm', ns=0.5, rough=0.9, tile=3.0)
principled('Ecorce', 'ecorce_col', nrm='ecorce_nrm', ns=1.0, rough=0.95, tile=1.1)
principled('Feuilles_Olivier', 'olivier_feuilles', rough=0.7, alpha_from_tex=True)
principled('Lavande', 'lavande', rough=0.85, alpha_from_tex=True)
principled('Graminees', 'graminees', rough=0.85, alpha_from_tex=True)
# végétation en volume (tiges, épis, brins) : couleurs unies, la lumière est cuite dans les sommets
principled('Lavande_Fleur', color=(0.33, 0.25, 0.56), rough=0.8)
principled('Lavande_Feuille', color=(0.4, 0.45, 0.36), rough=0.85)
principled('Graminee_Brin', color=(0.6, 0.57, 0.38), rough=0.85)
principled('Graminee_Vert', color=(0.42, 0.46, 0.3), rough=0.85)
# eau (présente pour la cuisson seulement : le navigateur dessine sa propre eau, reflets compris)
principled('Eau', color=(0.012, 0.02, 0.024), rough=0.07)
MATS['Eau'].node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value = 1.33
principled('Livre_Ocre', color=(0.55, 0.38, 0.22), rough=0.7)
principled('Livre_Creme', color=(0.82, 0.77, 0.68), rough=0.7)
principled('Livre_Olive', color=(0.35, 0.36, 0.26), rough=0.7)
principled('Livre_Brique', color=(0.48, 0.24, 0.17), rough=0.7)
principled('Noir_Mat', color=(0.02, 0.02, 0.02), rough=0.25)
principled('Abat_Jour', 'lin_ecru_col', rough=0.95, tile=0.4, emission=(1.0, 0.78, 0.55), estr=1.6)
principled('Ampoule', color=(1, 0.9, 0.75), emission=(1.0, 0.8, 0.55), estr=12.0)
principled('Toile_Art', color=(0.74, 0.66, 0.55), rough=0.9)
principled('Toile_Art_Sombre', color=(0.2, 0.19, 0.17), rough=0.9)

ORDER = list(MATS.keys())

# ---------------------------------------------------------------- hiérarchie
def empty(name, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.5
    o.location = loc
    scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o

ROOT = empty('Maison_Patio')
G = {}
for n in ['Structure', 'Toiture', 'Menuiseries', 'Vitrages', 'Exterieur', 'Jardin', 'Eclairage', 'Vues']:
    G[n] = empty(n, ROOT)
PIECES = {}
for key, label in [('Entree', "Piece_Entree"), ('Sejour', 'Piece_Sejour'), ('Salle_A_Manger', 'Piece_Salle_A_Manger'),
                   ('Cuisine', 'Piece_Cuisine'), ('Chambre', 'Piece_Chambre'), ('Salle_De_Bain', 'Piece_Salle_De_Bain'),
                   ('Bureau', 'Piece_Bureau'), ('Patio', 'Piece_Patio')]:
    PIECES[key] = empty(label, ROOT)

# ---------------------------------------------------------------- constructeur de maillages
class B:
    """Accumule des primitives dans un bmesh. Chaque face porte un index de matériau local."""
    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.fixed = self.bm.faces.layers.int.new('fixeduv')
        self.mats = []

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _new(self, before):
        return [f for f in self.bm.faces if f not in before]

    def box(self, x0, y0, z0, x1, y1, z1, mat, bevel=0.0, seg=2, rot=0.0, pivot=None, prof=0.5):
        before = set(self.bm.faces)
        vs = bmesh.ops.create_cube(self.bm, size=1.0)['verts']
        for v in vs:
            v.co = Vector(((v.co.x + .5) * (x1 - x0) + x0, (v.co.y + .5) * (y1 - y0) + y0, (v.co.z + .5) * (z1 - z0) + z0))
        if bevel > 0:
            b = min(bevel, abs(x1 - x0) * .45, abs(y1 - y0) * .45, abs(z1 - z0) * .45)
            edges = list({e for v in vs for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=list(vs) + edges, offset=b, offset_type='OFFSET', segments=seg,
                            profile=prof, affect='EDGES', clamp_overlap=True)
        new = self._new(before)
        k = self.mi(mat)
        for f in new:
            f.material_index = k
        if rot:
            self.rotate(new, rot, pivot or ((x0 + x1) / 2, (y0 + y1) / 2))
        return new

    def rotate(self, faces, ang, pivot, axis='Z'):
        verts = list({v for f in faces for v in f.verts})
        p = Vector((pivot[0], pivot[1], pivot[2] if len(pivot) > 2 else 0))
        bmesh.ops.rotate(self.bm, verts=verts, cent=p, matrix=Matrix.Rotation(ang, 3, axis))

    def lathe(self, prof, cx, cy, mat, n=24, sx=1.0, sy=1.0, z0=0.0, cap=True):
        """prof : liste (rayon, z) de bas en haut."""
        before = set(self.bm.faces)
        rings = []
        for (r, z) in prof:
            ring = []
            for i in range(n):
                a = i / n * math.tau
                ring.append(self.bm.verts.new((cx + math.cos(a) * r * sx, cy + math.sin(a) * r * sy, z0 + z)))
            rings.append(ring)
        for j in range(len(rings) - 1):
            for i in range(n):
                a, b = rings[j][i], rings[j][(i + 1) % n]
                c, d = rings[j + 1][(i + 1) % n], rings[j + 1][i]
                try:
                    self.bm.faces.new((a, b, c, d))
                except ValueError:
                    pass
        if cap and prof[0][0] > 0:
            try:
                self.bm.faces.new(list(reversed(rings[0])))
            except ValueError:
                pass
        if cap and prof[-1][0] > 0:
            try:
                self.bm.faces.new(rings[-1])
            except ValueError:
                pass
        new = self._new(before)
        k = self.mi(mat)
        for f in new:
            f.material_index = k
            f.smooth = True
        return new

    def cyl(self, cx, cy, z0, z1, r, mat, n=16):
        return self.lathe([(r, z0), (r, z1)], cx, cy, mat, n=n)

    def tube(self, pts, radii, mat, sides=8, vscale=1.0):
        """Tube le long d'une polyligne, UV cylindriques (écorce)."""
        before = set(self.bm.faces)
        rings, prev_n = [], None
        length = 0.0
        vs = []
        for i, p in enumerate(pts):
            p = Vector(p)
            if i < len(pts) - 1:
                d = (Vector(pts[i + 1]) - p).normalized()
            else:
                d = (p - Vector(pts[i - 1])).normalized()
            if i > 0 and i < len(pts) - 1:
                d = ((Vector(pts[i + 1]) - p).normalized() + (p - Vector(pts[i - 1])).normalized()).normalized()
            if prev_n is None:
                ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
                prev_n = d.cross(ref).normalized()
            n1 = (prev_n - d * prev_n.dot(d)).normalized()
            n2 = d.cross(n1)
            prev_n = n1
            if i > 0:
                length += (p - Vector(pts[i - 1])).length
            ring = []
            for k in range(sides):
                a = k / sides * math.tau
                ring.append(self.bm.verts.new(p + (n1 * math.cos(a) + n2 * math.sin(a)) * radii[i]))
            rings.append((ring, length))
        for j in range(len(rings) - 1):
            (ra, la), (rb, lb) = rings[j], rings[j + 1]
            for k in range(sides):
                f = self.bm.faces.new((ra[k], ra[(k + 1) % sides], rb[(k + 1) % sides], rb[k]))
                uvs = [(k / sides, la / vscale), ((k + 1) / sides, la / vscale), ((k + 1) / sides, lb / vscale), (k / sides, lb / vscale)]
                for loop, uv in zip(f.loops, uvs):
                    loop[self.uv].uv = uv
                f[self.fixed] = 1
                f.smooth = True
        # bout fermé
        try:
            f = self.bm.faces.new(rings[-1][0]); f[self.fixed] = 1
        except ValueError:
            pass
        new = self._new(before)
        k = self.mi(mat)
        for f in new:
            f.material_index = k
        return new

    def card(self, center, w, h, mat, rot=(0, 0, 0), pivot_bottom=False):
        """Quad texturé (UV 0..1), orienté par rotation Euler."""
        before = set(self.bm.faces)
        m = Euler(rot).to_matrix()
        c = Vector(center)
        z0 = 0 if pivot_bottom else -h / 2
        corners = [(-w / 2, 0, z0), (w / 2, 0, z0), (w / 2, 0, z0 + h), (-w / 2, 0, z0 + h)]
        vs = [self.bm.verts.new(c + m @ Vector(p)) for p in corners]
        f = self.bm.faces.new(vs)
        for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[self.uv].uv = uv
        f[self.fixed] = 1
        f.material_index = self.mi(mat)
        return [f]

    def grid(self, x0, x1, z0, z1, y, nx, nz, mat, fn=None):
        """Surface verticale (plan xz) déformable : fn(x, z) -> décalage en y. Pour les rideaux."""
        before = set(self.bm.faces)
        verts = [[self.bm.verts.new((x0 + (x1 - x0) * i / nx, y + (fn(x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz) if fn else 0),
                                     z0 + (z1 - z0) * j / nz)) for i in range(nx + 1)] for j in range(nz + 1)]
        for j in range(nz):
            for i in range(nx):
                f = self.bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
                for loop, uv in zip(f.loops, [(i / nx, j / nz), ((i + 1) / nx, j / nz), ((i + 1) / nx, (j + 1) / nz), (i / nx, (j + 1) / nz)]):
                    loop[self.uv].uv = (uv[0] * (x1 - x0) / 0.6, uv[1] * (z1 - z0) / 0.6)
                f[self.fixed] = 1
                f.smooth = True
        new = self._new(before)
        k = self.mi(mat)
        for f in new:
            f.material_index = k
        return new

    def finish(self, name, parent, lm='lm_mobilier', smooth=None, tile_mul=1.0, ext_mat=None, out=None,
               drop_ground=True, drop_down=False, drop_top=None):
        bm = self.bm
        bm.normal_update()
        # faces jamais visibles : dessous posés au sol, dessous de couvre-joints, dessus de murs sous la dalle
        dead = []
        for f in bm.faces:
            if f[self.fixed]:
                continue
            zs = [v.co.z for v in f.verts]
            if f.normal.z < -0.9 and (drop_down or max(zs) <= 0.02):
                dead.append(f)
            elif drop_top is not None and f.normal.z > 0.9 and min(zs) >= drop_top - 1e-3:
                dead.append(f)
        if dead:
            bmesh.ops.delete(bm, geom=dead, context='FACES')
        # matériau extérieur selon l'orientation des faces (murs)
        if ext_mat and out is not None:
            ke = self.mi(ext_mat)
            o = Vector(out)
            for f in bm.faces:
                if f.normal.dot(o) > 0.7:
                    f.material_index = ke
        # projection UV en cube, à l'échelle du monde (texture continue d'un objet à l'autre)
        for f in bm.faces:
            if f[self.fixed]:
                continue
            t = TILE.get(self.mats[f.material_index].name, 1.0) * tile_mul
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for loop in f.loops:
                co = loop.vert.co
                if ax == 2:
                    uv = (co.x / t, co.y / t)
                elif ax == 0:
                    uv = ((co.y if n.x > 0 else -co.y) / t, co.z / t)
                else:
                    uv = ((-co.x if n.y > 0 else co.x) / t, co.z / t)
                loop[self.uv].uv = uv
        me = bpy.data.meshes.new(name)
        bm.normal_update()
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(m)
        if smooth:
            for p in me.polygons:
                p.use_smooth = True
            try:
                me.set_sharp_from_angle(angle=math.radians(smooth))
            except Exception:
                pass
        ob = bpy.data.objects.new(name, me)
        scene.collection.objects.link(ob)
        # origine au centre de la boîte englobante
        if len(me.vertices):
            co = np.empty(len(me.vertices) * 3, dtype=np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            c = (co.min(axis=0) + co.max(axis=0)) / 2
            me.transform(Matrix.Translation(Vector(-c)))
            ob.location = Vector(c)
        ob.parent = parent
        if lm:
            ob['lightmap'] = lm
        return ob

def one(name, parent, lm='lm_mobilier', smooth=None, **kw):
    """Raccourci : un objet, une primitive box."""
    b = B()
    mat = kw.pop('mat')
    b.box(*kw.pop('bx'), mat, **kw)
    return b.finish(name, parent, lm=lm, smooth=smooth)

# ---------------------------------------------------------------- constantes
H = 3.0        # sous-plafond
ROOF = 3.42    # dessus de toiture
P = MATS

# ================================================================= STRUCTURE
def wall(name, x0, y0, x1, y1, z0, z1, mat_in, mat_out=None, out=None, holes=(), regions=(), parent=None, lm='lm_murs'):
    """Mur axé x ou y, découpé autour des baies. holes : (a0, a1, zlo, zhi) le long de l'axe.
    regions : (a0, a1, matériau extérieur) pour alterner pierre / enduit."""
    along_x = (x1 - x0) >= (y1 - y0)
    a0, a1 = (x0, x1) if along_x else (y0, y1)
    cuts = {a0, a1}
    for h in holes:
        cuts |= {h[0], h[1]}
    for r in regions:
        cuts |= {max(a0, min(a1, r[0])), max(a0, min(a1, r[1]))}
    cuts = sorted(cuts)
    parts = []
    for s0, s1 in zip(cuts[:-1], cuts[1:]):
        if s1 - s0 < 1e-4:
            continue
        mid = (s0 + s1) / 2
        hole = next((h for h in holes if h[0] <= mid <= h[1]), None)
        ext = mat_out
        for r in regions:
            if r[0] <= mid <= r[1]:
                ext = r[2]
        spans = [(z0, z1)] if not hole else [(z0, hole[2]), (hole[3], z1)]
        for zz0, zz1 in spans:
            if zz1 - zz0 < 1e-3:
                continue
            parts.append((s0, s1, zz0, zz1, ext))
    groups = {}
    for p in parts:
        groups.setdefault(p[4].name if p[4] else 'int', []).append(p)
    obs = []
    b = B()
    for s0, s1, zz0, zz1, ext in parts:
        if along_x:
            fs = b.box(s0, y0, zz0, s1, y1, zz1, mat_in)
        else:
            fs = b.box(x0, s0, zz0, x1, s1, zz1, mat_in)
        if ext and out is not None:
            k = b.mi(ext)
            for f in fs:
                f.normal_update()
                if f.normal.dot(Vector(out)) > 0.7:
                    f.material_index = k
    return b.finish(name, parent or G['Structure'], lm=lm, drop_top=H if z1 >= H - 1e-3 else None)

def window(name, axis, a0, a1, fixed, t, zlo, zhi, parent, mat=None, door=False):
    """Menuiserie en chêne + vitrage dans une baie. axis='x' : baie dans un mur le long de x (plan y = fixed)."""
    mat = mat or P['Chene']
    fw = 0.055
    b = B()
    def bx(u0, u1, d0, d1, z0, z1):
        if axis == 'x':
            b.box(u0, fixed + d0, z0, u1, fixed + d1, z1, mat, bevel=0.004, seg=1)
        else:
            b.box(fixed + d0, u0, z0, fixed + d1, u1, z1, mat, bevel=0.004, seg=1)
    d0, d1 = t / 2 - 0.05, t / 2 + 0.05
    bx(a0, a1, d0, d1, zlo, zlo + fw)          # bas
    bx(a0, a1, d0, d1, zhi - fw, zhi)          # haut
    bx(a0, a0 + fw, d0, d1, zlo, zhi)          # côtés
    bx(a1 - fw, a1, d0, d1, zlo, zhi)
    fr = b.finish(name + '_Cadre', parent, lm='lm_mobilier')
    g = B()
    if axis == 'x':
        g.box(a0 + fw, fixed + t / 2 - 0.006, zlo + fw, a1 - fw, fixed + t / 2 + 0.006, zhi - fw, P['Verre'])
    else:
        g.box(fixed + t / 2 - 0.006, a0 + fw, zlo + fw, fixed + t / 2 + 0.006, a1 - fw, zhi - fw, P['Verre'])
    gl = g.finish(name + '_Verre', G['Vitrages'], lm=None)
    return fr, gl

def glazing(name, axis, a0, a1, fixed, n, parent, door_panel=None, z1=2.92, ouvert=None):
    """Grande baie coulissante toute hauteur, cadres chêne fins, deux rails décalés.
    ouvert : indice du vantail glissé devant son voisin (passage ouvert pour la visite)."""
    b = B(); g = B()
    oak = P['Chene']
    w = (a1 - a0) / n
    def bx(bb, u0, u1, v0, v1, z0, zz1, mat, bev=0.003):
        if axis == 'x':
            bb.box(u0, fixed + v0, z0, u1, fixed + v1, zz1, mat, bevel=bev, seg=1)
        else:
            bb.box(fixed + v0, u0, z0, fixed + v1, u1, zz1, mat, bevel=bev, seg=1)
    # dormant : seuil encastré, tête, montants extrêmes
    bx(b, a0, a1, -0.09, 0.09, -0.01, 0.012, P['Metal_Noir'], 0)
    bx(b, a0, a1, -0.09, 0.09, z1, H, oak)
    bx(b, a0, a0 + 0.07, -0.09, 0.09, 0, z1, oak)
    bx(b, a1 - 0.07, a1, -0.09, 0.09, 0, z1, oak)
    for i in range(n):
        u0, u1 = a0 + i * w, a0 + (i + 1) * w
        if i == ouvert:
            u0, u1 = u0 + w * 0.94, u1 + w * 0.94
        off = -0.04 if i % 2 == 0 else 0.04
        fw = 0.05
        # ouvrant
        bx(b, u0, u1, off - 0.03, off + 0.03, 0.012, 0.012 + 0.07, oak)
        bx(b, u0, u1, off - 0.03, off + 0.03, z1 - 0.06, z1, oak)
        bx(b, u0, u0 + fw, off - 0.03, off + 0.03, 0.012, z1, oak)
        bx(b, u1 - fw, u1, off - 0.03, off + 0.03, 0.012, z1, oak)
        # poignée
        hx = u1 - 0.03 if i % 2 == 0 else u0 + 0.03
        if axis == 'x':
            b.box(hx - 0.012, fixed + off - 0.06, 0.95, hx + 0.012, fixed + off - 0.03, 1.25, P['Metal_Noir'], bevel=0.005, seg=1)
        else:
            b.box(fixed + off - 0.06, hx - 0.012, 0.95, fixed + off - 0.03, hx + 0.012, 1.25, P['Metal_Noir'], bevel=0.005, seg=1)
        bx(g, u0 + fw, u1 - fw, off - 0.006, off + 0.006, 0.08, z1 - 0.06, P['Verre'], 0)
    fr = b.finish(name + '_Menuiserie', parent, lm='lm_mobilier')
    gl = g.finish(name + '_Verre', G['Vitrages'], lm=None)
    return fr, gl

S = G['Structure']
T_EXT = 0.35

# --- socle et dalles
# terrain : prairie sèche autour du jardin (atlas de lumière dédié). Le bord s'efface (alpha des sommets)
# pour se fondre dans le sol du ciel photographique projeté (GroundedSkybox côté navigateur).
def terrain(r_in=15.0, r_out=34.0, step=1.0):
    bm = bmesh.new()
    n = int(r_out * 2 / step) + 1
    grid = {}
    for i in range(n):
        for j in range(n):
            x = -r_out + i * step; y = -r_out + j * step
            grid[i, j] = bm.verts.new((x, y, -0.06))
    for i in range(n - 1):
        for j in range(n - 1):
            vs = [grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]]
            cx = sum(v.co.x for v in vs) / 4; cy = sum(v.co.y for v in vs) / 4
            if math.hypot(cx, cy) > r_out or (-10.6 < cx < 10.6 and -9.0 < cy < 8.6):
                continue
            bm.faces.new(vs)
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    # léger modelé du sol, nul près de la maison
    for v in bm.verts:
        d = max(abs(v.co.x) - 10.6, abs(v.co.y) - 9.0, 0.0)
        v.co.z = -0.06 - min(d * 0.012, 0.12) + 0.05 * math.sin(v.co.x * 0.31) * math.cos(v.co.y * 0.27) * min(d / 4, 1)
    uv = bm.loops.layers.uv.new('UVMap')
    col = bm.loops.layers.color.new('Fondu')
    t = TILE['Terrain']
    for f in bm.faces:
        for l in f.loops:
            l[uv].uv = (l.vert.co.x / t, l.vert.co.y / t)
            r = math.hypot(l.vert.co.x, l.vert.co.y)
            a = 1.0 - min(max((r - r_in) / (r_out - r_in), 0.0), 1.0)
            l[col] = (1.0, 1.0, 1.0, a * a * (3 - 2 * a))
    me = bpy.data.meshes.new('Terrain'); bm.to_mesh(me); bm.free()
    me.materials.append(P['Terrain'])
    ob = bpy.data.objects.new('Terrain', me); scene.collection.objects.link(ob)
    ob.parent = G['Exterieur']; ob['lightmap'] = 'lm_terrain'; ob['terrain'] = 1
    # fondu : mélange avec un shader transparent selon l'alpha des sommets (rendus Cycles)
    nt = P['Terrain'].node_tree
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Fondu'
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
    outn = nt.nodes['Material Output']; bsdf = nt.nodes['Principled BSDF']
    nt.links.new(ca.outputs['Alpha'], mx.inputs['Fac'])
    nt.links.new(tr.outputs['BSDF'], mx.inputs[1]); nt.links.new(bsdf.outputs['BSDF'], mx.inputs[2])
    nt.links.new(mx.outputs['Shader'], outn.inputs['Surface'])
    return ob
# --- la maison posée sur l'eau : socle de pierre, eau à perte de vue, pas japonais vers l'entrée
EAU_Z = -0.42          # niveau de l'eau
SOCLE = (-10.4, -8.4, 10.4, 8.4)
def socle():
    x0, y0, x1, y1 = SOCLE
    b = B()
    # couronne de travertin autour des murs (le dessous de la maison n'est jamais vu),
    # bords en pierre qui plongent dans l'eau
    kp = b.mi(P['Pierre'])
    for bx in ((x0, y0, x1, -7.0), (x0, 7.0, x1, y1), (x0, -7.0, -9.0, 7.0), (9.0, -7.0, x1, 7.0)):
        for f in b.box(bx[0], bx[1], -0.75, bx[2], bx[3], -0.02, P['Travertin_Massif'], bevel=0.01, seg=1):
            f.normal_update()
            if abs(f.normal.z) < 0.5:
                f.material_index = kp
    b.finish('Socle', G['Exterieur'], lm='lm_socle')
    # pas japonais : dalles de pierre posées sur l'eau, de la rue jusqu'au seuil
    b = B()
    for k, (y, dx) in enumerate([(-9.25, 0.0), (-10.2, 0.12), (-11.15, -0.06), (-12.1, 0.08), (-13.05, -0.04)]):
        cx = -2.05 + dx
        b.box(cx - 0.72, y - 0.3, -0.7, cx + 0.72, y + 0.3, -0.2, P['Travertin_Massif'], bevel=0.015, seg=1)
    b.finish('Pas_Sur_Eau', G['Exterieur'], lm='lm_socle')
    # eau : grand plan sombre et lisse (cuisson seulement)
    bm = bmesh.new()
    s = 300.0
    vs = [bm.verts.new(v) for v in ((-s, -s, EAU_Z), (s, -s, EAU_Z), (s, s, EAU_Z), (-s, s, EAU_Z))]
    bm.faces.new(vs)
    me = bpy.data.meshes.new('Eau'); bm.to_mesh(me); bm.free()
    me.materials.append(P['Eau'])
    w = bpy.data.objects.new('Eau', me); scene.collection.objects.link(w)
    w.parent = G['Exterieur']; w['cuisson_seulement'] = 1
socle()

# sols intérieurs : une dalle par pièce (travertin)
ROOMS = {
    'Chambre': (-8.65, -6.65, -3.0, -1.56),
    'Salle_De_Bain': (-8.65, -1.44, -6.06, 1.5),
    'Entree': (-5.94, -1.44, -3.0, 1.5),
    'Sejour': (-8.65, 1.5, 1.0, 6.65),
    'Salle_A_Manger': (1.0, 1.5, 5.0, 6.65),
    'Cuisine': (5.0, 1.5, 8.65, 6.65),
    'Bureau': (6.35, -6.65, 8.65, -3.85),
}
for k, (x0, y0, x1, y1) in ROOMS.items():
    one('Sol_' + k, PIECES[k], lm='lm_sols', bx=(x0, y0, -0.06, x1, y1, 0.0), mat=P['Travertin'])

# patio et galerie couverte (même travertin, continuité intérieur / extérieur)
b = B()
b.box(-3.0, -7.0, -0.07, 6.0, 1.5, -0.005, P['Travertin'])
b.box(6.0, -3.5, -0.07, 8.65, 1.5, -0.005, P['Travertin'])
b.finish('Patio_Dallage', PIECES['Patio'], lm='lm_sols')

# --- murs extérieurs (épaisseur 35 cm). Pierre sur les volumes d'angle, enduit sur les longs pans.
wall('Mur_Ouest', -9.0, -7.0, -8.65, 7.0, -0.06, H, P['Enduit_Interieur'], P['Enduit'], out=(-1, 0, 0),
     holes=[(-0.9, 0.9, 1.75, 2.45), (2.8, 5.6, 0.0, 2.75)], regions=[(-7.0, -3.6, P['Pierre']), (5.9, 7.0, P['Pierre'])])
wall('Mur_Nord', -8.65, 6.65, 9.0, 7.0, -0.06, H, P['Enduit_Interieur'], P['Enduit'], out=(0, 1, 0),
     holes=[(-6.6, -1.2, 1.05, 1.85)], regions=[(-9.0, -7.6, P['Pierre']), (7.8, 9.0, P['Pierre'])])
wall('Mur_Est_Cuisine', 8.65, 1.85, 9.0, 6.65, -0.06, H, P['Enduit_Interieur'], P['Enduit'], out=(1, 0, 0),
     holes=[(3.0, 3.85, 0.95, 2.65)])
wall('Mur_Sud_Chambre', -9.0, -7.0, -3.35, -6.65, -0.06, H, P['Enduit_Interieur'], P['Pierre'], out=(0, -1, 0),
     holes=[(-7.45, -5.65, 0.45, 2.45)])
# pile de pierre à l'angle sud-est de l'aile ouest et pile côté cuisine
one('Pile_Pierre_Sud', S, lm='lm_murs', bx=(-3.35, -7.0, -0.06, -2.85, -6.4, H), mat=P['Pierre'])
one('Pile_Pierre_Cuisine', S, lm='lm_murs', bx=(8.25, 1.15, -0.06, 9.0, 1.85, H), mat=P['Pierre'])
# mur d'entrée sur rue (porte pivotante sous l'avant-toit)
wall('Mur_Entree_Rue', -2.85, -7.0, -1.2, -6.7, -0.06, H, P['Pierre'], P['Pierre'], out=(0, -1, 0),
     holes=[(-2.65, -1.5, 0.0, 2.55)])
# muret de patio avec jardinière (côté rue)
wall('Muret_Patio', -1.2, -7.0, 6.0, -6.7, -0.06, 1.15, P['Pierre'], P['Pierre'], out=(0, -1, 0))
one('Muret_Patio_Couvertine', S, lm='lm_murs', bx=(-1.22, -7.03, 1.15, 6.0, -6.67, 1.2), mat=P['Travertin_Massif'], bevel=0.008)
# mur de jardin est (enduit, couvertine pierre)
wall('Mur_Jardin_Est', 8.65, -3.5, 9.0, 1.15, -0.06, 2.6, P['Enduit'], P['Enduit'], out=(1, 0, 0))
one('Mur_Jardin_Est_Couvertine', S, lm='lm_murs', bx=(8.62, -3.5, 2.6, 9.03, 1.15, 2.66), mat=P['Travertin_Massif'], bevel=0.008)
# annexe bureau
wall('Mur_Bureau_Sud', 6.0, -7.0, 9.0, -6.65, -0.06, H, P['Enduit_Interieur'], P['Enduit'], out=(0, -1, 0),
     holes=[(7.3, 7.9, 0.9, 2.5)])
wall('Mur_Bureau_Est', 8.65, -6.65, 9.0, -3.5, -0.06, H, P['Enduit_Interieur'], P['Enduit'], out=(1, 0, 0))
wall('Mur_Bureau_Nord', 6.0, -3.85, 9.0, -3.5, -0.06, H, P['Enduit_Interieur'], P['Enduit'], out=(0, 1, 0))
wall('Mur_Bureau_Ouest', 6.0, -6.65, 6.35, -3.85, -0.06, H, P['Enduit_Interieur'], P['Pierre'], out=(-1, 0, 0),
     holes=[(-5.95, -4.25, 0.0, 2.7)])

# --- cloisons intérieures (12 cm)
wall('Cloison_Chambre', -8.65, -1.56, -3.0, -1.44, -0.06, H, P['Enduit_Interieur'],
     holes=[(-8.35, -7.55, 0.0, 2.25), (-4.75, -3.85, 0.0, 2.25)])
wall('Cloison_Bain_Entree', -6.06, -1.44, -5.94, 1.5, -0.06, H, P['Enduit_Interieur'])
wall('Cloison_Bain_Sejour', -8.65, 1.5, -5.94, 1.62, -0.06, H, P['Enduit_Interieur'])
# linteau entre entrée et séjour (grande ouverture)
one('Linteau_Entree_Sejour', S, lm='lm_murs', bx=(-5.94, 1.5, 2.55, -3.0, 1.62, H), mat=P['Enduit_Interieur'])

# --- grandes baies sur le patio
glazing('Baie_Chambre', 'y', -6.4, -1.56, -3.0, 2, PIECES['Chambre'])
glazing('Baie_Entree', 'y', -1.44, 1.5, -3.0, 1, PIECES['Entree'])
glazing('Baie_Sejour', 'x', -3.0, 1.0, 1.5, 2, PIECES['Sejour'], ouvert=0)
glazing('Baie_Salle_A_Manger', 'x', 1.0, 5.0, 1.5, 2, PIECES['Salle_A_Manger'])
glazing('Baie_Cuisine', 'x', 5.0, 8.25, 1.5, 2, PIECES['Cuisine'])
# fenêtres
window('Fenetre_Chambre', 'x', -7.45, -5.65, -7.0, T_EXT, 0.45, 2.45, PIECES['Chambre'])
window('Fenetre_Bain', 'y', -0.9, 0.9, -9.0, T_EXT, 1.75, 2.45, PIECES['Salle_De_Bain'])
window('Fenetre_Sejour_Ouest', 'y', 2.8, 5.6, -9.0, T_EXT, 0.0, 2.75, PIECES['Sejour'])
window('Fenetre_Sejour_Bandeau', 'x', -6.6, -1.2, 6.65, T_EXT, 1.05, 1.85, PIECES['Sejour'])
window('Fenetre_Cuisine', 'y', 3.0, 3.85, 8.65, T_EXT, 0.95, 2.65, PIECES['Cuisine'])
window('Fenetre_Bureau', 'x', 7.3, 7.9, -7.0, T_EXT, 0.9, 2.5, PIECES['Bureau'])
window('Porte_Vitree_Bureau', 'y', -5.95, -4.25, 6.0, T_EXT, 0.0, 2.7, PIECES['Bureau'])
# appuis de fenêtre en pierre
one('Appui_Fenetre_Chambre', S, lm='lm_murs', bx=(-7.55, -7.1, 0.4, -5.55, -6.95, 0.45), mat=P['Travertin_Massif'], bevel=0.005)
one('Appui_Fenetre_Bureau', S, lm='lm_murs', bx=(7.22, -7.1, 0.85, 7.98, -6.95, 0.9), mat=P['Travertin_Massif'], bevel=0.005)

# --- porte d'entrée pivotante en chêne (lames verticales)
b = B()
for i in range(8):
    x = -2.63 + i * 0.1425
    b.box(x + 0.004, -6.9, 0.01, x + 0.1425 - 0.004, -6.83, 2.53, P['Chene_Fonce'], bevel=0.006, seg=2)
b.box(-1.85, -6.94, 0.85, -1.82, -6.9, 1.75, P['Laiton'], bevel=0.008, seg=2)
b.finish('Porte_Entree_Pivotante', G['Menuiseries'], lm='lm_mobilier', smooth=40)

# ================================================================= TOITURE (dalle en L + annexe)
def slab_poly(name, pts, z0, z1, top, side, bottom, parent, lm):
    bm = bmesh.new()
    vb = [bm.verts.new((x, y, z0)) for x, y in pts]
    vt = [bm.verts.new((x, y, z1)) for x, y in pts]
    bm.faces.new(list(reversed(vb)))
    bm.faces.new(vt)
    n = len(pts)
    for i in range(n):
        bm.faces.new((vb[i], vb[(i + 1) % n], vt[(i + 1) % n], vt[i]))
    bm.normal_update()
    b = B()
    b.bm.free()
    b.bm = bm
    b.uv = bm.loops.layers.uv.new('UVMap')
    b.fixed = bm.faces.layers.int.new('fixeduv')
    kt, ks, kb = b.mi(top), b.mi(side), b.mi(bottom)
    for f in bm.faces:
        f.material_index = kt if f.normal.z > 0.5 else (kb if f.normal.z < -0.5 else ks)
    return b.finish(name, parent, lm=lm)

L_OUT = [(-9.35, -7.35), (-1.2, -7.35), (-1.2, -0.3), (9.35, -0.3), (9.35, 7.35), (-9.35, 7.35)]
slab_poly('Toiture_Dalle', L_OUT, H + 0.001, ROOF, P['Zinc'], P['Zinc'], P['Chene'], G['Toiture'], 'lm_toit')
slab_poly('Toiture_Annexe', [(5.7, -7.35), (9.35, -7.35), (9.35, -3.2), (5.7, -3.2)], H + 0.001, ROOF, P['Zinc'], P['Zinc'], P['Chene'], G['Toiture'], 'lm_toit')
# acrotère / bandeau sombre en débord
b = B()
def fascia_ring(pts):
    n = len(pts)
    for i in range(n):
        (xa, ya), (xb, yb) = pts[i], pts[(i + 1) % n]
        if abs(ya - yb) < 1e-6:
            b.box(min(xa, xb) - 0.04, ya - 0.04, H - 0.06, max(xa, xb) + 0.04, ya + 0.04, ROOF + 0.07, P['Zinc'], bevel=0.006, seg=1)
        else:
            b.box(xa - 0.04, min(ya, yb) - 0.04, H - 0.06, xa + 0.04, max(ya, yb) + 0.04, ROOF + 0.07, P['Zinc'], bevel=0.006, seg=1)
fascia_ring(L_OUT)
fascia_ring([(5.7, -7.35), (9.35, -7.35), (9.35, -3.2), (5.7, -3.2)])
b.finish('Toiture_Bandeau', G['Toiture'], lm='lm_toit')
# joints debout du zinc (orientés nord-sud, comme sur la vue de dessus)
b = B()
x = -9.1
while x < 9.3:
    if x < -1.25:
        b.box(x - 0.012, -7.3, ROOF, x + 0.012, 7.3, ROOF + 0.045, P['Zinc'])
    else:
        b.box(x - 0.012, -0.25, ROOF, x + 0.012, 7.3, ROOF + 0.045, P['Zinc'])
        if 5.75 < x < 9.3:
            b.box(x - 0.012, -7.3, ROOF, x + 0.012, -3.25, ROOF + 0.045, P['Zinc'])
    x += 0.52
b.finish('Toiture_Joints_Debout', G['Toiture'], lm='lm_toit', drop_down=True)
# spots encastrés dans les sous-faces
b = B()
for (x, y) in [(-2.1, -5.5), (-2.1, -3.0), (-2.1, -0.5), (0.0, 0.6), (2.5, 0.6), (5.0, 0.6), (7.5, 0.6),
               (-6.0, 4.0), (-3.0, 3.0), (3.0, 3.2), (6.8, 2.6), (-5.8, -4.2), (-4.5, 0.0), (-7.4, 0.0), (7.5, -5.2)]:
    b.lathe([(0.045, H - 0.004), (0.045, H - 0.001)], x, y, P['Metal_Noir'], n=12)
    b.lathe([(0.0, H - 0.006), (0.028, H - 0.006)], x, y, P['Ampoule'], n=12, cap=False)
b.finish('Spots_Encastres', G['Eclairage'], lm=None)

# ================================================================= MOBILIER & DÉCOR
def books(b, x0, y, z, length, depth, along='x', seed=1):
    r = random.Random(seed)
    x = x0
    cols = [P['Livre_Ocre'], P['Livre_Creme'], P['Livre_Olive'], P['Livre_Brique'], P['Livre_Creme']]
    while x < x0 + length - 0.03:
        t = r.uniform(0.022, 0.045); h = r.uniform(0.2, 0.3); d = depth * r.uniform(0.8, 1.0)
        if along == 'x':
            b.box(x, y, z, x + t, y + d, z + h, r.choice(cols))
        else:
            b.box(y, x, z, y + d, x + t, z + h, r.choice(cols))
        x += t + 0.002

def vase(b, cx, cy, z, h, r, mat, shape=0):
    if shape == 0:   # amphore
        prof = [(r * .55, 0), (r * .9, h * .15), (r, h * .45), (r * .75, h * .8), (r * .42, h * .92), (r * .48, h), (r * .4, h), (r * .35, h * .9)]
    elif shape == 1:  # bol
        prof = [(r * .45, 0), (r * .8, h * .3), (r, h), (r * .92, h), (r * .7, h * .35), (0.0, h * .2)]
    else:            # bouteille haute
        prof = [(r * .7, 0), (r, h * .25), (r * .95, h * .6), (r * .35, h * .85), (r * .28, h), (r * .22, h), (r * .2, h * .9)]
    b.lathe(prof, cx, cy, mat, n=28, z0=z)

def branches_in_vase(b, cx, cy, z, n=5, h=0.9, seed=3):
    r = random.Random(seed)
    for i in range(n):
        a = r.uniform(0, math.tau)
        b.card((cx + math.cos(a) * 0.05, cy + math.sin(a) * 0.05, z), r.uniform(0.35, 0.5), h * r.uniform(0.8, 1.1),
               P['Feuilles_Olivier'], rot=(r.uniform(-.25, .25), r.uniform(-.3, .3), a), pivot_bottom=True)

def cushion(b, x0, y0, z0, x1, y1, z1, mat, rot=0.0, tilt=0.0, pillow=0.08):
    fs = b.box(x0, y0, z0, x1, y1, z1, mat, bevel=pillow, seg=4, prof=0.7)
    if tilt:
        b.rotate(fs, tilt, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), axis='X')
    if rot:
        b.rotate(fs, rot, ((x0 + x1) / 2, (y0 + y1) / 2, 0))
    return fs

def chair(b, cx, cy, rot, wood, seat):
    fs = []
    for dx in (-0.21, 0.21):
        for dy in (-0.2, 0.2):
            fs += b.lathe([(0.017, 0), (0.014, 0.44)], cx + dx, cy + dy, wood, n=10)
    fs += b.box(cx - 0.23, cy - 0.22, 0.42, cx + 0.23, cy + 0.22, 0.46, wood, bevel=0.012, seg=2)
    fs += b.box(cx - 0.2, cy - 0.19, 0.46, cx + 0.2, cy + 0.19, 0.48, seat, bevel=0.01, seg=2)
    for dx in (-0.21, 0.21):
        fs += b.lathe([(0.015, 0.44), (0.013, 0.82)], cx + dx, cy + 0.2, wood, n=10)
    fs += b.box(cx - 0.24, cy + 0.17, 0.66, cx + 0.24, cy + 0.23, 0.82, wood, bevel=0.015, seg=2)
    b.rotate(fs, rot, (cx, cy, 0))

def lamp_table(b, cx, cy, z, scale=1.0):
    vase(b, cx, cy, z, 0.3 * scale, 0.09 * scale, P['Ceramique_Sable'], shape=0)
    b.lathe([(0.012, z + 0.3 * scale), (0.012, z + 0.36 * scale)], cx, cy, P['Laiton'], n=8)
    b.lathe([(0.17 * scale, z + 0.33 * scale), (0.13 * scale, z + 0.55 * scale), (0.125 * scale, z + 0.55 * scale), (0.165 * scale, z + 0.335 * scale)], cx, cy, P['Abat_Jour'], n=32, cap=False)

LIGHTS = []
def light(name, loc, power, color=(1.0, 0.74, 0.48), radius=0.06, kind='POINT', size=None, rot=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = power
    ld.color = color
    if kind == 'POINT':
        ld.shadow_soft_size = radius
    elif kind == 'AREA':
        ld.size = size or 0.5
    o = bpy.data.objects.new(name, ld)
    o.location = loc
    if rot:
        o.rotation_euler = rot
    scene.collection.objects.link(o)
    o.parent = G['Eclairage']
    LIGHTS.append(o)
    return o

# ---------------- OBJETS SCANNÉS CC0 (Poly Haven, scans.mjs)
SCANS = os.path.join(HERE, 'scans', 'models')
def prop(pid, name, parent, loc, rot=0.0, height=None, scale=1.0, lm='lm_mobilier', rendu_seulement=False, max_tris=3200):
    """Importe un objet scanné, le pose au sol de loc (x, y, z), tourné de rot autour de z et mis à l'échelle."""
    d = os.path.join(SCANS, pid)
    path = os.path.join(d, [f for f in os.listdir(d) if f.endswith('.gltf')][0])
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        o.data.transform(mw); o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    ob = meshes[0]
    if len(meshes) > 1:
        with bpy.context.temp_override(active_object=ob, selected_editable_objects=meshes, object=ob):
            bpy.ops.object.join()
    # allègement : un vase de 30 cm n'a pas besoin de 11 000 triangles
    ntri = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if ntri > max_tris:
        md = ob.modifiers.new('allege', 'DECIMATE'); md.ratio = max_tris / ntri
        with bpy.context.temp_override(object=ob, active_object=ob):
            bpy.ops.object.modifier_apply(modifier='allege')
    me = ob.data
    co = np.array([v.co[:] for v in me.vertices])
    lo, hi = co.min(0), co.max(0)
    s = (height / (hi[2] - lo[2])) if height else scale
    m = (Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot, 4, 'Z') @ Matrix.Scale(s, 4)
         @ Matrix.Translation(Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))))
    me.transform(m)
    co = np.array([v.co[:] for v in me.vertices]); c = (co.min(0) + co.max(0)) / 2
    me.transform(Matrix.Translation(Vector(-c))); ob.location = Vector(c)
    ob.name = name; me.name = name
    for coll in list(ob.users_collection):
        coll.objects.unlink(ob)
    scene.collection.objects.link(ob)
    ob.parent = parent
    if lm:
        ob['lightmap'] = lm
    if rendu_seulement:
        ob['rendu_seulement'] = 1   # présent dans les rendus Cycles (panoramas), retiré du GLB temps réel
    return ob

# ---------------- SÉJOUR
PS = PIECES['Sejour']
b = B()   # canapé long en lin, assise basse
sx0, sx1, sy0, sy1 = -4.8, -1.6, 4.75, 5.8
b.box(sx0 + 0.05, sy0 + 0.05, 0.0, sx1 - 0.05, sy1 - 0.05, 0.08, P['Chene_Fonce'], bevel=0.01)
b.box(sx0, sy0, 0.08, sx1, sy1, 0.36, P['Lin'], bevel=0.05, seg=3)
for i in range(3):
    x0 = sx0 + 0.2 + i * (sx1 - sx0 - 0.4) / 3
    cushion(b, x0 + 0.01, sy0 + 0.02, 0.36, x0 + (sx1 - sx0 - 0.4) / 3 - 0.01, sy1 - 0.25, 0.52, P['Lin'], pillow=0.07)
    cushion(b, x0 + 0.02, sy1 - 0.33, 0.42, x0 + (sx1 - sx0 - 0.4) / 3 - 0.02, sy1 - 0.05, 0.9, P['Lin'], tilt=-0.18, pillow=0.1)
cushion(b, sx0, sy0, 0.36, sx0 + 0.2, sy1, 0.64, P['Lin'], pillow=0.08)
cushion(b, sx1 - 0.2, sy0, 0.36, sx1, sy1, 0.64, P['Lin'], pillow=0.08)
cushion(b, sx0 + 0.3, sy1 - 0.5, 0.5, sx0 + 0.75, sy1 - 0.36, 0.92, P['Lin_Taupe'], rot=0.25, tilt=-0.25, pillow=0.06)
cushion(b, sx1 - 0.78, sy1 - 0.5, 0.5, sx1 - 0.3, sy1 - 0.36, 0.9, P['Lin_Sable'], rot=-0.2, tilt=-0.25, pillow=0.06)
# plaid jeté sur l'accoudoir
b.box(sx1 - 0.55, sy0 - 0.06, 0.5, sx1 - 0.15, sy1 - 0.2, 0.55, P['Lin_Sable'], bevel=0.02, seg=2)
b.box(sx1 - 0.55, sy0 - 0.08, 0.12, sx1 - 0.15, sy0 - 0.03, 0.55, P['Lin_Sable'], bevel=0.02, seg=2)
b.finish('Canape_Lin', PS, smooth=40)
# tapis
one('Tapis_Sejour', PS, bx=(-5.6, 2.6, 0.0, -0.9, 5.95, 0.014), mat=P['Laine'], bevel=0.006, seg=1)
# table basse : bloc de travertin + objets
b = B()
b.box(-3.85, 3.55, 0.0, -2.55, 4.3, 0.34, P['Travertin_Massif'], bevel=0.012, seg=2)
b.box(-3.05, 3.7, 0.34, -2.7, 3.97, 0.37, P['Livre_Creme'], bevel=0.003)
b.box(-3.02, 3.72, 0.37, -2.73, 3.95, 0.395, P['Livre_Ocre'], bevel=0.003)
b.finish('Table_Basse_Travertin', PS, smooth=40)
prop('wooden_bowl_01', 'Coupe_Bois_Sejour', PS, (-3.4, 3.95, 0.34), rot=0.6, height=0.09)
# fauteuil (piètement chêne, coussins lin)
def armchair(name, cx, cy, rot, parent, fabric=P['Lin_Sable']):
    b = B()
    fs = []
    fs += b.box(cx - 0.42, cy - 0.4, 0.0, cx + 0.42, cy + 0.42, 0.06, P['Chene'], bevel=0.015)
    fs += b.box(cx - 0.42, cy - 0.4, 0.06, cx - 0.34, cy + 0.42, 0.55, P['Chene'], bevel=0.02)
    fs += b.box(cx + 0.34, cy - 0.4, 0.06, cx + 0.42, cy + 0.42, 0.55, P['Chene'], bevel=0.02)
    fs += cushion(b, cx - 0.34, cy - 0.38, 0.12, cx + 0.34, cy + 0.36, 0.34, fabric, pillow=0.07)
    fs += cushion(b, cx - 0.33, cy + 0.2, 0.3, cx + 0.33, cy + 0.42, 0.78, fabric, tilt=-0.2, pillow=0.08)
    b.rotate(fs, rot, (cx, cy, 0))
    return b.finish(name, parent, smooth=40)
prop('modern_arm_chair_01', 'Fauteuil_Sejour', PS, (-5.3, 3.6, 0.0), rot=math.pi / 2 + 0.18, height=0.86)
# lampadaire champignon
b = B()
b.lathe([(0.0, 0.0), (0.16, 0.0), (0.16, 0.025), (0.0, 0.03)], -5.3, 5.55, P['Metal_Noir'], n=24)
b.cyl(-5.3, 5.55, 0.03, 1.45, 0.012, P['Metal_Noir'], n=8)
b.lathe([(0.28, 1.42), (0.27, 1.47), (0.22, 1.58), (0.12, 1.64), (0.0, 1.66)], -5.3, 5.55, P['Ceramique'], n=36)
b.lathe([(0.0, 1.43), (0.26, 1.425)], -5.3, 5.55, P['Ampoule'], n=24, cap=False)
b.finish('Lampadaire_Champignon', PS, smooth=50)
light('Lumiere_Lampadaire', (-5.3, 5.55, 1.35), 35)
# enfilade derrière le canapé + céramiques
b = B()
b.box(-5.2, 6.15, 0.0, -1.3, 6.63, 0.62, P['Chene'], bevel=0.01)
for i in range(1, 4):
    x = -5.2 + i * 0.975
    b.box(x - 0.003, 6.14, 0.06, x + 0.003, 6.15, 0.58, P['Chene_Fonce'])
vase(b, -2.0, 6.4, 0.62, 0.55, 0.15, P['Ceramique'], shape=0)
branches_in_vase(b, -2.0, 6.4, 1.1, n=6, h=0.9, seed=11)
b.finish('Enfilade_Sejour', PS, smooth=45)
prop('ceramic_vase_02', 'Vase_Enfilade_1', PS, (-4.75, 6.4, 0.62), rot=0.4, height=0.34)
prop('ceramic_vase_03', 'Vase_Enfilade_2', PS, (-4.35, 6.42, 0.62), rot=1.0, height=0.42)
prop('potted_plant_02', 'Plante_Sejour', PS, (1.1, 6.15, 0.0), rot=2.2, height=1.05, rendu_seulement=True)
# bibliothèque murale en chêne (mur ouest)
b = B()
bx0, bx1, by0, by1 = -8.65, -8.25, 1.85, 2.75
for (y0, y1) in [(1.85, 2.7), (5.7, 6.55)]:
    b.box(-8.65, y0, 0.0, -8.27, y0 + 0.04, 2.6, P['Chene'])
    b.box(-8.65, y1 - 0.04, 0.0, -8.27, y1, 2.6, P['Chene'])
    for z in [0.0, 0.42, 0.9, 1.38, 1.86, 2.56]:
        b.box(-8.65, y0, z, -8.27, y1, z + 0.04, P['Chene'])
    for zi, z in enumerate([0.46, 0.94, 1.42, 1.9]):
        books(b, y0 + 0.06, -8.62, z, (y1 - y0) * 0.55, 0.3, along='y', seed=int(y0 * 10) + zi)
        vase(b, -8.46, y1 - 0.16, z, 0.18 + zi * 0.03, 0.07, [P['Ceramique'], P['Ceramique_Sable'], P['Ceramique_Sombre']][zi % 3], shape=zi % 3)
b.finish('Bibliotheque_Chene', PS, smooth=45)
# banquette basse sous la fenêtre ouest (pierre + coussin)
b = B()
b.box(-8.65, 2.8, 0.0, -8.1, 5.6, 0.4, P['Travertin_Massif'], bevel=0.01)
cushion(b, -8.6, 2.85, 0.4, -8.12, 5.55, 0.5, P['Lin_Sable'], pillow=0.04)
cushion(b, -8.62, 3.0, 0.48, -8.45, 3.55, 0.85, P['Lin_Taupe'], tilt=0.0, pillow=0.06)
b.finish('Banquette_Fenetre', PS, smooth=40)
# tableau
b = B()
b.box(-0.6, 6.6, 1.0, 0.8, 6.65, 2.1, P['Chene'], bevel=0.004)
b.box(-0.55, 6.595, 1.05, 0.75, 6.6, 2.05, P['Toile_Art'])
b.box(-0.45, 6.59, 1.12, 0.1, 6.595, 1.72, P['Toile_Art_Sombre'])
b.lathe([(0.0, 0.0), (0.26, 0.0)], 0.0, 0.0, P['Ceramique_Sable'], n=40, cap=False)
fs = [f for f in b.bm.faces if f.material_index == b.mi(P['Ceramique_Sable'])]
b.rotate(fs, math.pi / 2, (0, 0, 0), axis='X')
bmesh.ops.translate(b.bm, verts=list({v for f in fs for v in f.verts}), vec=Vector((0.3, 6.588, 1.62)))
b.finish('Tableau_Sejour', PS)

# ---------------- SALLE À MANGER
PD = PIECES['Salle_A_Manger']
b = B()
b.box(1.8, 3.7, 0.72, 4.2, 4.7, 0.77, P['Chene'], bevel=0.008)
for x in (2.1, 3.9):
    b.box(x - 0.04, 3.85, 0.0, x + 0.04, 4.55, 0.72, P['Chene'], bevel=0.01)
b.box(2.1, 4.17, 0.18, 3.9, 4.23, 0.24, P['Chene'], bevel=0.008)
vase(b, 3.0, 4.2, 0.77, 0.12, 0.17, P['Ceramique_Sable'], shape=1)
b.finish('Table_Repas_Chene', PD, smooth=40)
prop('potted_plant_04', 'Plante_Table_Repas', PD, (2.45, 4.25, 0.77), rot=0.3, height=0.3)
for i, (cx, cy, rot) in enumerate([(2.3, 3.4, math.pi), (3.0, 3.4, math.pi), (3.7, 3.4, math.pi),
                                   (2.3, 5.0, 0), (3.0, 5.0, 0), (3.7, 5.0, 0)]):
    b = B()
    chair(b, cx, cy, rot, P['Chene'], P['Corde'])
    b.finish(f'Chaise_{i + 1}', PD, smooth=40)
b = B()   # suspension dôme
b.cyl(3.0, 4.2, 2.15, H, 0.004, P['Metal_Noir'], n=6)
b.lathe([(0.36, 1.85), (0.35, 1.9), (0.28, 2.04), (0.14, 2.13), (0.0, 2.16)], 3.0, 4.2, P['Ceramique'], n=40)
b.lathe([(0.0, 1.86), (0.34, 1.855)], 3.0, 4.2, P['Ampoule'], n=24, cap=False)
b.finish('Suspension_Dome', PD, smooth=50)
light('Lumiere_Suspension', (3.0, 4.2, 1.75), 60)
b = B()   # buffet bas mur nord
b.box(1.6, 6.2, 0.12, 4.4, 6.63, 0.75, P['Chene'], bevel=0.01)
b.box(1.7, 6.25, 0.0, 4.3, 6.6, 0.12, P['Chene_Fonce'])
for i in range(1, 4):
    x = 1.6 + i * 0.7
    b.box(x - 0.003, 6.19, 0.16, x + 0.003, 6.2, 0.72, P['Chene_Fonce'])
lamp_table(b, 1.95, 6.42, 0.75)
vase(b, 3.95, 6.42, 0.75, 0.2, 0.1, P['Ceramique'], shape=1)
b.finish('Buffet_Chene', PD, smooth=45)
prop('ceramic_vase_01', 'Vase_Buffet', PD, (3.6, 6.4, 0.75), rot=0.2, height=0.4)
light('Lumiere_Lampe_Buffet', (1.95, 6.42, 1.15), 12)

# ---------------- CUISINE
PK = PIECES['Cuisine']
b = B()   # linéaire mur nord : caissons chêne, plan travertin, crédence
b.box(5.0, 6.05, 0.1, 8.65, 6.65, 0.88, P['Chene'], bevel=0.004)
b.box(5.05, 6.1, 0.0, 8.65, 6.6, 0.1, P['Noir_Mat'])
for i in range(1, 6):
    x = 5.0 + i * (3.65 / 6)
    b.box(x - 0.003, 6.04, 0.12, x + 0.003, 6.05, 0.86, P['Chene_Fonce'])
b.box(4.98, 6.0, 0.88, 8.65, 6.65, 0.92, P['Travertin_Massif'], bevel=0.004)
b.box(5.0, 6.62, 0.92, 8.65, 6.65, 1.55, P['Travertin_Massif'])
b.box(6.2, 6.15, 0.86, 6.85, 6.5, 0.921, P['Metal_Noir'])                     # évier
b.tube([(6.52, 6.56, 0.92), (6.52, 6.56, 1.22), (6.52, 6.45, 1.3), (6.52, 6.32, 1.22)], [0.012] * 4, P['Laiton'], sides=10)
b.box(5.0, 6.35, 1.7, 7.4, 6.65, 1.74, P['Chene'], bevel=0.004)              # étagère ouverte
for i, x in enumerate([5.25, 5.55, 5.9, 6.4, 6.75, 7.1]):
    vase(b, x, 6.5, 1.74, [0.18, 0.1, 0.25, 0.12, 0.2, 0.08][i], [0.07, 0.11, 0.06, 0.12, 0.08, 0.1][i],
         [P['Ceramique'], P['Ceramique_Sable'], P['Ceramique'], P['Ceramique_Sombre'], P['Ceramique'], P['Ceramique_Sable']][i], shape=i % 3)
b.finish('Cuisine_Lineaire', PK, smooth=45)
b = B()   # colonnes hautes mur est + four
b.box(8.05, 4.75, 0.0, 8.65, 6.0, 2.6, P['Chene'], bevel=0.004)
b.box(8.04, 5.1, 0.0, 8.05, 5.104, 2.58, P['Chene_Fonce'])
b.box(8.04, 5.55, 0.0, 8.05, 5.554, 2.58, P['Chene_Fonce'])
b.box(8.035, 5.12, 0.95, 8.05, 5.53, 1.55, P['Noir_Mat'], bevel=0.004)
b.finish('Cuisine_Colonnes', PK, smooth=45)
b = B()   # îlot : caisson chêne, plateau travertin à retombées
b.box(5.75, 3.7, 0.0, 7.95, 4.6, 0.86, P['Chene'], bevel=0.006)
b.box(5.6, 3.6, 0.86, 8.1, 4.7, 0.92, P['Travertin_Massif'], bevel=0.006)
b.box(5.6, 3.6, 0.0, 5.66, 4.7, 0.86, P['Travertin_Massif'], bevel=0.004)
b.box(8.04, 3.6, 0.0, 8.1, 4.7, 0.86, P['Travertin_Massif'], bevel=0.004)
b.box(6.6, 3.95, 0.92, 7.3, 4.45, 0.926, P['Noir_Mat'], bevel=0.003)         # plaque
vase(b, 6.1, 4.15, 0.92, 0.12, 0.18, P['Ceramique'], shape=1)
b.lathe([(0.08, 0.92), (0.08, 0.93), (0.0, 0.93)], 7.7, 4.1, P['Chene'], n=20)
b.finish('Ilot_Central', PK, smooth=45)
for i, x in enumerate([6.2, 6.85, 7.5]):
    b = B()
    b.lathe([(0.0, 0.0), (0.17, 0.0), (0.17, 0.02), (0.02, 0.03)], x, 3.25, P['Metal_Noir'], n=20)
    b.cyl(x, 3.25, 0.02, 0.62, 0.02, P['Metal_Noir'], n=8)
    b.lathe([(0.0, 0.62), (0.19, 0.62), (0.2, 0.66), (0.18, 0.69), (0.0, 0.7)], x, 3.25, P['Chene'], n=28)
    b.finish(f'Tabouret_{i + 1}', PK, smooth=50)
b = B()   # deux suspensions au-dessus de l'îlot
for x in (6.35, 7.35):
    b.cyl(x, 4.15, 1.95, H, 0.003, P['Metal_Noir'], n=6)
    b.lathe([(0.13, 1.72), (0.12, 1.8), (0.06, 1.93), (0.0, 1.95)], x, 4.15, P['Ceramique'], n=28)
    b.lathe([(0.0, 1.725), (0.12, 1.722)], x, 4.15, P['Ampoule'], n=16, cap=False)
b.finish('Suspensions_Ilot', PK, smooth=50)
light('Lumiere_Ilot_1', (6.35, 4.15, 1.65), 18)
light('Lumiere_Ilot_2', (7.35, 4.15, 1.65), 18)

# ---------------- ENTRÉE
PE = PIECES['Entree']
b = B()
b.box(-5.94, -0.8, 0.0, -5.6, 0.8, 0.06, P['Chene_Fonce'])
b.box(-5.94, -0.8, 0.74, -5.56, 0.8, 0.8, P['Chene'], bevel=0.006)
for y in (-0.76, 0.72):
    b.box(-5.92, y, 0.0, -5.6, y + 0.04, 0.74, P['Chene'])
vase(b, -5.75, 0.45, 0.8, 0.5, 0.13, P['Ceramique_Sable'], shape=0)
branches_in_vase(b, -5.75, 0.45, 1.2, n=7, h=1.0, seed=5)
vase(b, -5.75, -0.4, 0.8, 0.1, 0.13, P['Ceramique_Sombre'], shape=1)
b.finish('Console_Entree', PE, smooth=45)
b = B()   # miroir rond
b.lathe([(0.0, 0.0), (0.52, 0.0)], 0, 0, P['Miroir'], n=48, cap=False)
b.lathe([(0.52, 0.0), (0.55, 0.0), (0.55, 0.02), (0.52, 0.02)], 0, 0, P['Laiton'], n=48, cap=False)
fs = list(b.bm.faces)
b.rotate(fs, math.pi / 2, (0, 0, 0), axis='Y')
bmesh.ops.translate(b.bm, verts=list(b.bm.verts), vec=Vector((-5.93, 0.0, 1.6)))
b.finish('Miroir_Rond', PE, smooth=50)
one('Tapis_Entree', PE, bx=(-5.3, -0.9, 0.0, -3.5, 0.9, 0.012), mat=P['Laine'], bevel=0.005, seg=1)
b = B()   # tabouret en pierre
b.lathe([(0.17, 0.0), (0.18, 0.2), (0.17, 0.42), (0.0, 0.43)], -5.35, -1.1, P['Travertin_Massif'], n=28)
b.finish('Tabouret_Pierre', PE, smooth=50)

# ---------------- CHAMBRE
PC = PIECES['Chambre']
b = B()   # lit
b.box(-8.65, -5.55, 0.0, -8.58, -2.65, 1.15, P['Chene'], bevel=0.008)          # tête de lit
b.box(-8.58, -5.0, 0.0, -6.45, -3.2, 0.32, P['Lin_Taupe'], bevel=0.04, seg=3)
cushion(b, -8.55, -4.97, 0.32, -6.48, -3.23, 0.54, P['Lin'], pillow=0.06)                       # matelas
cushion(b, -8.0, -5.06, 0.48, -6.38, -3.14, 0.6, P['Lin'], pillow=0.05)                         # couette
b.box(-6.45, -5.06, 0.15, -6.38, -3.14, 0.58, P['Lin'], bevel=0.03, seg=2)                       # retombée
cushion(b, -7.25, -5.1, 0.6, -6.82, -3.1, 0.64, P['Lin_Sable'], pillow=0.02)                     # jeté
for (y0, y1) in [(-4.9, -4.15), (-4.05, -3.3)]:
    cushion(b, -8.5, y0, 0.54, -8.18, y1, 0.92, P['Lin'], tilt=0, pillow=0.1)
cushion(b, -8.2, -4.4, 0.54, -8.02, -3.8, 0.84, P['Lin_Sable'], pillow=0.07)
b.finish('Lit', PC, smooth=40)
for i, y in enumerate((-5.55, -2.65)):
    b = B()
    y0 = y - 0.48 if i == 0 else y
    b.box(-8.58, y0, 0.0, -8.1, y0 + 0.48, 0.5, P['Chene'], bevel=0.01)
    lamp_table(b, -8.34, y0 + 0.24, 0.5, scale=0.85)
    b.finish(f'Chevet_{i + 1}', PC, smooth=45)
    light(f'Lumiere_Chevet_{i + 1}', (-8.34, y0 + 0.24, 0.85), 10)
b = B()   # banc en bout de lit
b.box(-6.2, -4.85, 0.0, -5.8, -3.35, 0.42, P['Chene'], bevel=0.012)
cushion(b, -6.18, -4.83, 0.42, -5.82, -3.37, 0.48, P['Lin_Sable'], pillow=0.03)
b.finish('Banc_Lit', PC, smooth=40)
b = B()   # dressing toute hauteur
b.box(-7.4, -2.16, 0.0, -4.95, -1.56, 2.65, P['Chene'], bevel=0.004)
for i in range(1, 5):
    x = -7.4 + i * 0.49
    b.box(x - 0.003, -2.17, 0.02, x + 0.003, -2.16, 2.63, P['Chene_Fonce'])
for i in range(5):
    x = -7.4 + i * 0.49 + (0.45 if i % 2 == 0 else 0.04)
    b.box(x - 0.008, -2.19, 0.9, x + 0.008, -2.16, 1.5, P['Laiton'], bevel=0.004)
b.finish('Dressing_Chene', PC, smooth=45)
one('Tapis_Chambre', PC, bx=(-7.6, -5.7, 0.0, -5.4, -2.5, 0.014), mat=P['Laine'], bevel=0.006, seg=1)
armchair('Fauteuil_Chambre', -4.1, -5.75, -2.47, PC, fabric=P['Lin'])
b = B()
b.box(-4.6, -6.6, 1.1, -3.6, -6.55, 2.2, P['Chene'], bevel=0.004)
b.box(-4.55, -6.555, 1.15, -3.65, -6.55, 2.15, P['Toile_Art_Sombre'])
b.finish('Tableau_Chambre', PC)

# ---------------- SALLE DE BAIN
PB = PIECES['Salle_De_Bain']
one('Lambris_Travertin_Bain', PB, lm='lm_murs', bx=(-8.65, -1.44, 0.0, -8.62, 1.5, 1.2), mat=P['Travertin_Massif'])
b = B()   # baignoire îlot ovale
prof = [(0.3, 0.0), (0.36, 0.08), (0.42, 0.45), (0.43, 0.55), (0.39, 0.56), (0.36, 0.2), (0.0, 0.16)]
b.lathe(prof, -7.95, 0.0, P['Ceramique'], n=40, sx=1.0, sy=2.05)
b.tube([(-7.35, 0.75, 0.0), (-7.35, 0.75, 0.95), (-7.45, 0.75, 1.02), (-7.55, 0.75, 0.97)], [0.014] * 4, P['Laiton'], sides=10)
b.finish('Baignoire_Ilot', PB, smooth=40)
b = B()   # vasque suspendue
b.box(-7.7, 1.0, 0.45, -6.2, 1.44, 0.82, P['Chene'], bevel=0.008)
b.box(-7.72, 0.97, 0.82, -6.18, 1.44, 0.86, P['Travertin_Massif'], bevel=0.004)
b.lathe([(0.12, 0.0), (0.2, 0.05), (0.22, 0.14), (0.2, 0.14), (0.18, 0.06), (0.0, 0.04)], -6.95, 1.18, P['Ceramique'], n=32, z0=0.86)
b.tube([(-6.95, 1.42, 1.15), (-6.95, 1.3, 1.15), (-6.95, 1.27, 1.1)], [0.01] * 3, P['Laiton'], sides=8)
b.box(-7.5, 1.43, 1.25, -6.4, 1.44, 2.25, P['Miroir'], bevel=0.0)
b.finish('Meuble_Vasque', PB, smooth=40)
b = B()
b.box(-6.4, -1.4, 0.0, -6.1, -1.1, 0.45, P['Chene'], bevel=0.01)
vase(b, -6.25, -1.25, 0.45, 0.3, 0.1, P['Ceramique_Sable'], shape=2)
branches_in_vase(b, -6.25, -1.25, 0.72, n=4, h=0.6, seed=9)
b.box(-8.4, -1.25, 0.0, -8.1, -0.95, 0.02, P['Laine'])
b.finish('Tabouret_Bain', PB, smooth=40)
light('Lumiere_Miroir', (-6.95, 1.2, 2.35), 15)

# ---------------- BUREAU (annexe)
PO = PIECES['Bureau']
b = B()
b.box(6.7, -6.6, 0.72, 8.4, -5.9, 0.76, P['Chene'], bevel=0.006)
for x in (6.75, 8.3):
    b.box(x, -6.55, 0.0, x + 0.05, -5.95, 0.72, P['Chene'], bevel=0.008)
lamp_table(b, 8.1, -6.4, 0.76, scale=0.8)
b.box(7.0, -6.35, 0.76, 7.45, -6.05, 0.78, P['Livre_Creme'], bevel=0.003)
vase(b, 6.9, -6.4, 0.76, 0.16, 0.06, P['Ceramique_Sombre'], shape=2)
b.finish('Bureau_Chene', PO, smooth=45)
b = B(); chair(b, 7.5, -5.55, 0.0, P['Chene'], P['Corde']); b.finish('Chaise_Bureau', PO, smooth=40)
b = B()
b.box(6.4, -3.88, 0.0, 8.6, -3.85, 2.2, P['Chene'])
for x in (6.4, 8.56):
    b.box(x, -4.25, 0.0, x + 0.04, -3.85, 2.2, P['Chene'], bevel=0.003)
for z in [0.0, 0.4, 0.85, 1.3, 1.75, 2.16]:
    b.box(6.44, -4.25, z, 8.56, -3.88, z + 0.035, P['Chene'], bevel=0.003)
for z in [0.435, 0.885, 1.335, 1.785]:
    books(b, 6.5, -4.2, z, 1.3, 0.28, seed=int(z * 10))
    vase(b, 8.3, -4.05, z, 0.2, 0.08, P['Ceramique_Sable'], shape=int(z * 3) % 3)
b.finish('Etagere_Bureau', PO, smooth=45)
light('Lumiere_Bureau', (8.1, -6.4, 1.05), 8)
one('Tapis_Bureau', PO, bx=(6.6, -6.2, 0.0, 8.3, -4.5, 0.012), mat=P['Laine'], bevel=0.005, seg=1)

# ---------------- RIDEAUX (voilages lin)
def curtain(name, parent, x0, x1, y, rot=0.0, pivot=(0, 0)):
    b = B()
    fs = b.grid(x0, x1, 0.02, 2.88, y, int((x1 - x0) / 0.04), 6, P['Rideau'],
                fn=lambda x, z: 0.045 * math.sin(x * 34.0) + 0.012 * math.sin(x * 91.0 + z))
    if rot:
        b.rotate(fs, rot, (pivot[0], pivot[1], 0))
    return b.finish(name, parent, lm=None, smooth=80)
curtain('Voilage_Chambre_1', PC, -6.3, -5.65, 3.15, rot=math.pi / 2, pivot=(0, 0))   # le long de la baie x=-3
curtain('Voilage_Sejour', PS, -3.0, -2.35, 1.62)
curtain('Voilage_Cuisine', PK, 7.65, 8.2, 1.62)
curtain('Voilage_Salle_A_Manger', PD, 4.4, 4.95, 1.62)
# réorienter le voilage de la chambre (créé le long de x puis tourné)
o = bpy.data.objects['Voilage_Chambre_1']

# ================================================================= VÉGÉTATION
# volumes que la végétation ne doit pas traverser (intérieurs + dessous de toiture)
AVOID = [(-9.1, -2.9, -7.1, 7.1, -1, 3.6), (-3.0, 9.1, 1.4, 7.1, -1, 3.6), (5.95, 9.1, -7.1, -3.45, -1, 3.6),
         (-9.45, -1.1, -7.45, 7.45, 2.9, 3.6), (-3.1, 9.45, -0.4, 7.45, 2.9, 3.6), (5.6, 9.45, -7.45, -3.1, 2.9, 3.6)]
def blocked(p, margin=0.0):
    return any(b[0] - margin < p[0] < b[1] + margin and b[2] - margin < p[1] < b[3] + margin and b[4] < p[2] < b[5] for b in AVOID)

def olive_tree(name, base, scale, seed, parent, leaves_per_tip=10, crown=1.0):
    r = random.Random(seed)
    trunk = B(); foliage = B()
    tips = []
    base = Vector(base)

    def branch(p, d, L, rad, depth):
        pts, rads = [p.copy()], [rad]
        q, dd = p.copy(), d.copy()
        steps = 5
        for i in range(1, steps + 1):
            dd = (dd + Vector((r.uniform(-.35, .35), r.uniform(-.35, .35), r.uniform(-.05, .25)))).normalized()
            q = q + dd * (L / steps)
            if blocked(q, 0.15):
                break
            pts.append(q.copy()); rads.append(rad * (1 - 0.45 * i / steps))
        if len(pts) < 3:
            return
        trunk.tube(pts, rads, P['Ecorce'], sides=5 if rad > 0.03 else 3, vscale=0.8)
        q = pts[-1]
        if depth == 0 or len(pts) < 6:
            tips.append((q, dd))
            tips.append((pts[len(pts) // 2], dd))
            return
        n = 2 if depth > 1 else r.choice((2, 3, 3))
        for k in range(n):
            a = r.uniform(0, math.tau)
            side = Vector((math.cos(a), math.sin(a), 0))
            nd = (dd * 0.9 + side * r.uniform(0.45, 0.9) + Vector((0, 0, 0.25))).normalized()
            branch(q, nd, L * r.uniform(0.62, 0.8), rads[-1] * 0.85, depth - 1)
        if depth <= 2:
            m = pts[2]
            a = r.uniform(0, math.tau)
            branch(m, (Vector((math.cos(a), math.sin(a), 0.6))).normalized(), L * 0.5, rads[2] * 0.6, 0)

    stems = 3
    for s in range(stems):
        a = s / stems * math.tau + r.uniform(-.3, .3)
        out = Vector((math.cos(a), math.sin(a), 0))
        start = base + out * 0.06 * scale
        h = r.uniform(1.15, 1.45) * scale
        pts, rads = [], []
        for i in range(9):
            t = i / 8
            tw = t * 1.3 + s
            off = out * (0.06 + t * r.uniform(0.25, 0.4)) * scale + Vector((math.cos(tw), math.sin(tw), 0)) * 0.05 * scale * math.sin(t * 3)
            pts.append(base + off + Vector((0, 0, t * h)))
            flare = 1.0 + max(0, 0.2 - t) * 3.0
            rads.append(0.13 * scale * (1 - 0.4 * t) * flare)
        trunk.tube(pts, rads, P['Ecorce'], sides=8, vscale=0.8)
        d = (pts[-1] - pts[-2]).normalized()
        for k in range(2):
            a2 = a + (k - 0.5) * 1.3 + r.uniform(-.3, .3)
            nd = (d + Vector((math.cos(a2), math.sin(a2), 0)) * 0.7).normalized()
            branch(pts[-1], nd, 1.05 * scale * crown, rads[-1] * 0.8, 3)
    # cartes de feuillage autour des extrémités
    for (q, dd) in tips:
        for k in range(leaves_per_tip):
            off = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 0.7))).normalized() * r.uniform(0.05, 0.38) * scale
            c = q + off
            yaw = r.uniform(0, math.tau)
            pitch = r.uniform(-0.9, 0.9)
            s_ = r.uniform(0.3, 0.52) * scale
            if blocked(c, s_ * 0.5):
                continue
            foliage.card(c, s_, s_, P['Feuilles_Olivier'], rot=(pitch, r.uniform(-0.6, 0.6), yaw))
    t = trunk.finish(name + '_Tronc', parent, lm=None, smooth=70)
    f = foliage.finish(name + '_Feuillage', parent, lm=None)
    t['vertex_bake'] = 1; f['vertex_bake'] = 1
    t.pop('lightmap', None); f.pop('lightmap', None)
    return t, f

def bush(b, cx, cy, mat, size, r, n=3, z=0.0):
    a0 = r.uniform(0, math.pi)
    for k in range(n):
        b.card((cx + r.uniform(-.05, .05), cy + r.uniform(-.05, .05), z), size * r.uniform(0.85, 1.15), size * r.uniform(0.7, 0.95), mat,
               rot=(r.uniform(-.1, .1), 0, a0 + k * math.pi / n), pivot_bottom=True)

def rock(b, cx, cy, s, r, mat):
    before = set(b.bm.faces)
    res = bmesh.ops.create_icosphere(b.bm, subdivisions=2, radius=1.0)
    for v in res['verts']:
        n = v.co.normalized()
        k = 1 + 0.18 * math.sin(n.x * 5 + r.random()) * math.cos(n.y * 4) + r.uniform(-0.05, 0.05)
        v.co = Vector((cx + n.x * s * 1.3 * k, cy + n.y * s * k, max(-0.05, n.z * s * 0.6 * k + s * 0.15)))
    for f in b._new(before):
        f.material_index = b.mi(mat); f.smooth = True

# ---------------- végétation en volume : vraies tiges, épis et brins (plus de cartes plates)
def ribbon(b, pts, widths, mat, up=None):
    """Ruban fin le long d'une polyligne (feuille étroite, tige, brin d'herbe)."""
    vs = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ref = up or Vector((0, 0, 1))
        s = d.cross(ref)
        if s.length < 1e-4:
            s = d.cross(Vector((1, 0, 0)))
        s.normalize()
        vs.append((b.bm.verts.new(p - s * widths[i] / 2), b.bm.verts.new(p + s * widths[i] / 2)))
    k = b.mi(mat)
    for i in range(len(vs) - 1):
        f = b.bm.faces.new((vs[i][0], vs[i][1], vs[i + 1][1], vs[i + 1][0]))
        f.material_index = k; f[b.fixed] = 1

def lavande_3d(b, cx, cy, z, size, r):
    """Touffe de lavande : coussin de feuilles gris-vert, tiges fines, épis violets en fuseau."""
    for k in range(56):
        a = r.uniform(0, math.tau); tilt = r.uniform(0.3, 1.2)
        L = size * r.uniform(0.2, 0.32)
        d = Vector((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)))
        p0 = Vector((cx + r.gauss(0, size * 0.07), cy + r.gauss(0, size * 0.07), z))
        ribbon(b, [p0, p0 + d * L * 0.6, p0 + d * L], [0.018, 0.015, 0.003], P['Lavande_Feuille'], up=d.cross(Vector((0, 0, 1))) if tilt > 0.2 else None)
    n = int(34 * size / 0.7)
    for k in range(n):
        a = r.uniform(0, math.tau); lean = r.uniform(0.04, 0.45)
        d = Vector((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean)))
        p0 = Vector((cx + r.gauss(0, size * 0.05), cy + r.gauss(0, size * 0.05), z + size * 0.1))
        L = size * r.uniform(0.48, 0.74)
        top = p0 + d * L + Vector((0, 0, -0.02 * lean))
        ribbon(b, [p0, p0 + d * L * 0.5, top], [0.006, 0.005, 0.004], P['Lavande_Feuille'])
        sl = r.uniform(0.07, 0.12)
        f = b.tube([top, top + d * sl * 0.45, top + d * sl], [0.009, 0.013, 0.004], P['Lavande_Fleur'], sides=4, vscale=0.1)

def graminee_3d(b, cx, cy, z, size, r, n=60):
    """Graminée ornementale : brins fins arqués, quelques épis clairs."""
    for k in range(n):
        a = r.uniform(0, math.tau); lean = r.uniform(0.05, 0.85)
        L = size * r.uniform(0.55, 1.0)
        d = Vector((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean)))
        p0 = Vector((cx + r.gauss(0, size * 0.04), cy + r.gauss(0, size * 0.04), z))
        droop = Vector((math.cos(a), math.sin(a), 0)) * L * 0.25 * lean
        pts = [p0, p0 + d * L * 0.4, p0 + d * L * 0.75 + droop * 0.5, p0 + d * L + droop + Vector((0, 0, -L * 0.12 * lean))]
        ribbon(b, pts, [0.009, 0.008, 0.005, 0.0015], P['Graminee_Brin'] if r.random() < 0.6 else P['Graminee_Vert'])

# olivier principal du patio : olivier scanné (Poly Haven, CC0), massif de gravier, lavandes, galets
TREE = (3.0, -2.6)
def olivier_scanne(name, base, height, rot, parent):
    """Ajoute l'olivier converti par arbre_scanne.py (tronc scanné + cartes de feuillage photographié)."""
    path = os.path.join(HERE, 'arbre_olivier.blend')
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n.startswith('Olivier_')]
    obs = [o for o in dst.objects if o is not None]
    zmax = max(v.co.z for o in obs for v in o.data.vertices)
    s = height / zmax
    out = []
    for o in obs:
        scene.collection.objects.link(o)
        o.data.transform(Matrix.Translation(Vector(base)) @ Matrix.Rotation(rot, 4, 'Z') @ Matrix.Scale(s, 4))
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3); c = (co.min(0) + co.max(0)) / 2
        o.data.transform(Matrix.Translation(Vector(-c))); o.location = Vector(c)
        o.name = name + o.name[len('Olivier'):]
        o.parent = parent
        o['vertex_bake'] = 1
        out.append(o)
    return out
olivier_scanne('Olivier_Patio', (TREE[0], TREE[1], 0.06), 5.2, 0.6, PIECES['Patio'])
b = B()
b.lathe([(1.75, 0.0), (1.75, 0.1), (1.6, 0.1), (1.6, 0.07), (0.0, 0.07)], TREE[0], TREE[1], P['Gravier'], n=56, z0=-0.06)
b.finish('Massif_Olivier_Terre', PIECES['Patio'], lm='lm_sols', smooth=30)
b = B()
b.lathe([(1.82, -0.02), (1.82, 0.12), (1.68, 0.12), (1.68, 0.02)], TREE[0], TREE[1], P['Travertin_Massif'], n=64, cap=False)
b.finish('Massif_Olivier_Bordure', PIECES['Patio'], lm='lm_mobilier', smooth=30)
rr = random.Random(5)
b = B()
for k in range(12):
    a = k / 12 * math.tau + rr.uniform(-.2, .2); d = rr.uniform(0.85, 1.4)
    x, y = TREE[0] + math.cos(a) * d, TREE[1] + math.sin(a) * d
    if k % 4 == 3:
        graminee_3d(b, x, y, 0.07, rr.uniform(0.5, 0.7), rr, n=45)
    else:
        lavande_3d(b, x, y, 0.07, rr.uniform(0.6, 0.8), rr)
b.finish('Massif_Olivier_Lavandes', PIECES['Patio'], lm=None)['vertex_bake'] = 1
b = B()
for k in range(4):
    a = rr.uniform(0, math.tau); d = rr.uniform(0.5, 1.3)
    rock(b, TREE[0] + math.cos(a) * d, TREE[1] + math.sin(a) * d, rr.uniform(0.12, 0.22), rr, P['Roche'])
b.finish('Massif_Olivier_Rochers', PIECES['Patio'], lm='lm_mobilier', smooth=60)

# jardinière derrière le muret de rue
b = B()
b.box(-1.2, -6.7, -0.06, 6.0, -6.05, 0.55, P['Pierre'])
b.box(-1.15, -6.68, 0.5, 5.95, -6.08, 0.56, P['Gravier'])
b.finish('Jardiniere_Patio', PIECES['Patio'], lm='lm_murs')
b = B()
for k in range(15):
    x = -0.75 + k * 0.46 + rr.uniform(-.08, .08)
    if k % 5 == 2:
        graminee_3d(b, x, -6.38, 0.56, rr.uniform(0.55, 0.7), rr, n=40)
    else:
        lavande_3d(b, x, -6.38, 0.56, rr.uniform(0.62, 0.82), rr)
b.finish('Jardiniere_Lavandes', PIECES['Patio'], lm=None)['vertex_bake'] = 1

# mobilier du patio : chaises longues sous la galerie, jarres, banc
def lounger(name, cx, cy, rot, parent):
    b = B(); fs = []
    fs += b.box(cx - 0.33, cy - 0.95, 0.0, cx + 0.33, cy + 0.95, 0.06, P['Chene_Fonce'], bevel=0.015)
    for dx in (-0.3, 0.3):
        fs += b.box(cx + dx - 0.03, cy - 0.95, 0.06, cx + dx + 0.03, cy + 0.95, 0.3, P['Chene_Fonce'], bevel=0.012)
    fs += cushion(b, cx - 0.3, cy - 0.9, 0.3, cx + 0.3, cy + 0.4, 0.38, P['Lin'], pillow=0.04)
    back = cushion(b, cx - 0.3, cy + 0.35, 0.3, cx + 0.3, cy + 0.95, 0.38, P['Lin'], pillow=0.04)
    b.rotate(back, 0.75, (cx, cy + 0.38, 0.34), axis='X')
    fs += back
    b.rotate(fs, rot, (cx, cy, 0))
    return b.finish(name, parent, smooth=40)
lounger('Chaise_Longue_1', -0.4, -0.95, 0.0, PIECES['Patio'])
lounger('Chaise_Longue_2', 0.7, -0.95, 0.0, PIECES['Patio'])
b = B()
b.lathe([(0.2, 0.0), (0.22, 0.4), (0.0, 0.41)], 0.15, -1.35, P['Travertin_Massif'], n=28)
vase(b, 0.15, -1.35, 0.41, 0.08, 0.1, P['Ceramique'], shape=1)
b.finish('Table_Appoint_Patio', PIECES['Patio'], smooth=50)
for i, (x, y, h, rad) in enumerate([(-2.35, -5.9, 0.95, 0.36), (7.85, 0.8, 0.8, 0.32), (-2.4, -4.95, 0.6, 0.25), (8.1, -3.0, 1.0, 0.38)]):
    b = B()
    prof = [(rad * .55, 0), (rad * .85, h * .2), (rad, h * .55), (rad * .8, h * .85), (rad * .62, h * .95), (rad * .68, h), (rad * .58, h), (rad * .5, h * .9), (0.0, h * .85)]
    b.lathe(prof, x, y, P['Terre_Cuite'], n=32)
    b.finish(f'Jarre_Terre_Cuite_{i + 1}', PIECES['Patio'], smooth=50)
    if i in (0, 3):     # graminées en volume dans les deux grandes jarres, les autres restent nues
        bb = B(); graminee_3d(bb, x, y, h * 0.86, 0.62, rr, n=55)
        bb.finish(f'Jarre_Plante_{i + 1}', PIECES['Patio'], lm=None)['vertex_bake'] = 1
b = B()
b.box(8.05, -2.6, 0.0, 8.65, 0.6, 0.42, P['Travertin_Massif'], bevel=0.01)
cushion(b, 8.08, -2.4, 0.42, 8.62, -0.4, 0.5, P['Lin_Sable'], pillow=0.03)
b.finish('Banc_Pierre_Patio', PIECES['Patio'], smooth=40)

# (plus de jardin extérieur : la maison est posée sur l'eau, voir socle())

# ================================================================= POINTS DE VUE (pour le futur parcours au scroll)
VUES = {
    'Ensemble': ((24, -26, 13), (0, 0, 1)),
    'Facade_Entree': ((-4.5, -17, 1.7), (-2.0, -6.8, 1.6)),
    'Patio': ((-1.6, -5.6, 1.6), (4.5, 1.5, 1.7)),
    'Entree': ((-3.4, -1.0, 1.6), (-5.9, 0.6, 1.3)),
    'Sejour': ((0.5, 2.1, 1.55), (-6.0, 5.0, 1.0)),
    'Salle_A_Manger': ((-0.3, 2.3, 1.6), (4.0, 5.6, 1.0)),
    'Cuisine': ((4.0, 2.2, 1.6), (8.3, 5.6, 1.1)),
    'Chambre': ((-3.5, -2.3, 1.55), (-8.3, -4.6, 0.8)),
    'Salle_De_Bain': ((-6.3, -1.2, 1.6), (-8.3, 0.8, 0.8)),
    'Bureau': ((6.7, -4.1, 1.6), (8.2, -6.5, 1.0)),
    'Depuis_Le_Sejour': ((-2.0, 4.8, 1.25), (4.0, -4.0, 1.8)),
}
for k, (eye, tgt) in VUES.items():
    e = empty('Vue_' + k, G['Vues'], loc=eye); e['cible'] = list(tgt)
    t = empty('Cible_' + k, G['Vues'], loc=tgt)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'maison_patio.blend'))
nobj = len([o for o in bpy.data.objects if o.type == 'MESH'])
ntri = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
print(f'BUILD OK  objets maillés={nobj}  triangles~={ntri}')
