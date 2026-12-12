import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix

OUT_DIR = "/workspace/assets/models"
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, color, roughness=0.45, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def bake_vertex_ao_and_uv(obj, base_color):
    """Ensure every mesh has UV coordinates and subtle vertical-gradient vertex color AO."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    color_layer = bm.loops.layers.color.verify()

    zs = [v.co.z for v in bm.verts]
    z_min = min(zs) if zs else 0.0
    z_max = max(zs) if zs else 1.0
    z_span = max(0.001, z_max - z_min)

    for face in bm.faces:
        n = face.normal
        # Box projection UVs
        for loop in face.loops:
            co = loop.vert.co
            if abs(n.z) >= abs(n.x) and abs(n.z) >= abs(n.y):
                u, v = co.x * 0.5, co.y * 0.5
            elif abs(n.x) >= abs(n.y):
                u, v = co.y * 0.5, co.z * 0.5
            else:
                u, v = co.x * 0.5, co.z * 0.5
            loop[uv_layer].uv = (u, v)
            # Subtle vertical AO gradient
            t = (co.z - z_min) / z_span
            ao = 0.78 + 0.22 * t
            loop[color_layer] = (
                min(1.0, base_color[0] * ao),
                min(1.0, base_color[1] * ao),
                min(1.0, base_color[2] * ao),
                1.0,
            )

    bm.to_mesh(mesh)
    bm.free()


def add_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel=0.02, color=(0.8, 0.8, 0.8)):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=min(bevel, min(size) * 0.28),
            segments=2,
            affect='EDGES',
        )
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    bake_vertex_ao_and_uv(obj, color)
    return obj


def add_cylinder(name, radius, depth, loc, rot=(0, 0, 0), mat=None, segs=16, color=(0.5, 0.5, 0.5)):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    bake_vertex_ao_and_uv(obj, color)
    return obj


def add_sphere(name, radius, loc, scale=(1, 1, 1), mat=None, segs=14, color=(0.8, 0.8, 0.8)):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=10, radius=radius)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    if mat:
        obj.data.materials.append(mat)
    bake_vertex_ao_and_uv(obj, color)
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_lights=False,
        export_cameras=False,
        export_apply=True,
        export_image_format='AUTO',
        export_image_quality=85,
        export_vertex_color='ACTIVE',
    )
    print(f"Exported {path}")


def ground_root(objs):
    """Shift objects in Z so minimum world Z == 0."""
    min_z = 1e9
    for obj in objs:
        if obj.type != 'MESH':
            continue
        for v in obj.data.vertices:
            wz = (obj.matrix_world @ v.co).z
            if wz < min_z:
                min_z = wz
    if min_z < 1e8 and abs(min_z) > 1e-5:
        for obj in objs:
            if obj.parent is None:
                obj.location.z -= min_z


# ---------------------------------------------------------
# 1. COURIER MOTORCYCLE / SCOOTER + RIDER + DELIVERY BOX
#    Forward = +Y in Blender -> -Z in Three.js, wait:
#    In glTF export from Blender (+Y forward -> -Z in glTF, +Z up -> +Y up)
#    Let's build all vehicles facing +Y in Blender (so they face -Z in Three.js, or we know exact heading).
# ---------------------------------------------------------
def build_courier_moto():
    reset_scene()
    m_body = make_material("MotoBody", (0.86, 0.22, 0.16), roughness=0.28, metallic=0.35)
    m_dark = make_material("MotoDark", (0.12, 0.13, 0.15), roughness=0.55, metallic=0.2)
    m_chrome = make_material("MotoChrome", (0.78, 0.80, 0.84), roughness=0.22, metallic=0.85)
    m_tire = make_material("MotoTire", (0.08, 0.08, 0.09), roughness=0.82, metallic=0.0)
    m_seat = make_material("MotoSeat", (0.14, 0.13, 0.13), roughness=0.72)
    m_box = make_material("DeliveryBox", (0.82, 0.84, 0.87), roughness=0.32, metallic=0.55)
    m_box_stripe = make_material("BoxStripe", (0.95, 0.56, 0.10), roughness=0.35)
    m_headlight = make_material("Headlight", (1.0, 0.96, 0.82), roughness=0.1, emission=(1.0, 0.95, 0.78), emission_strength=2.5)
    m_taillight = make_material("Taillight", (0.95, 0.12, 0.08), roughness=0.2, emission=(0.95, 0.12, 0.08), emission_strength=2.0)
    m_wind = make_material("Windshield", (0.70, 0.82, 0.92), roughness=0.12, metallic=0.1)
    m_jacket = make_material("RiderJacket", (0.18, 0.22, 0.26), roughness=0.65)
    m_vest = make_material("RiderHiVis", (0.88, 0.92, 0.18), roughness=0.45)
    m_jeans = make_material("RiderJeans", (0.16, 0.25, 0.42), roughness=0.8)
    m_helmet = make_material("RiderHelmet", (0.20, 0.23, 0.28), roughness=0.25, metallic=0.4)
    m_visor = make_material("HelmetVisor", (0.05, 0.07, 0.10), roughness=0.1, metallic=0.8)

    objs = []
    # Wheels (centered at z=0.32, radius=0.32 -> grounded at z=0)
    for wname, wy in [("WheelFront", 0.74), ("WheelRear", -0.68)]:
        wheel_empty = bpy.data.objects.new(wname, None)
        wheel_empty.location = (0.0, wy, 0.32)
        bpy.context.collection.objects.link(wheel_empty)
        tire = add_cylinder(f"{wname}_Tire", 0.32, 0.14, (0, 0, 0), rot=(0, math.pi / 2, 0), mat=m_tire, segs=18, color=(0.1, 0.1, 0.1))
        rim = add_cylinder(f"{wname}_Rim", 0.20, 0.155, (0, 0, 0), rot=(0, math.pi / 2, 0), mat=m_chrome, segs=14, color=(0.8, 0.8, 0.85))
        tire.parent = wheel_empty
        rim.parent = wheel_empty
        objs.extend([wheel_empty, tire, rim])

    # Chassis floorboard & lower deck
    objs.append(add_box("Floorboard", (0.48, 0.82, 0.12), (0, 0.02, 0.30), mat=m_dark, bevel=0.03, color=(0.15, 0.15, 0.18)))
    # Main side body panels
    objs.append(add_box("BodyMain", (0.46, 0.96, 0.34), (0, -0.22, 0.54), mat=m_body, bevel=0.06, color=(0.86, 0.22, 0.16)))
    # Front leg shield / fairing
    objs.append(add_box("FrontShield", (0.46, 0.24, 0.72), (0, 0.54, 0.68), rot=(-0.22, 0, 0), mat=m_body, bevel=0.06, color=(0.86, 0.22, 0.16)))
    objs.append(add_box("FrontFender", (0.20, 0.42, 0.10), (0, 0.74, 0.58), rot=(-0.18, 0, 0), mat=m_body, bevel=0.03, color=(0.86, 0.22, 0.16)))
    # Headlight & windshield
    objs.append(add_box("Headlight", (0.26, 0.10, 0.15), (0, 0.68, 0.86), rot=(-0.15, 0, 0), mat=m_headlight, bevel=0.02, color=(1.0, 0.96, 0.82)))
    objs.append(add_box("Windshield", (0.36, 0.05, 0.30), (0, 0.56, 1.18), rot=(-0.38, 0, 0), mat=m_wind, bevel=0.01, color=(0.7, 0.82, 0.92)))
    # Taillight
    objs.append(add_box("Taillight", (0.28, 0.08, 0.12), (0, -0.73, 0.66), mat=m_taillight, bevel=0.02, color=(0.95, 0.12, 0.08)))
    # Handlebars & forks
    objs.append(add_cylinder("ForkL", 0.028, 0.64, (-0.12, 0.68, 0.62), rot=(-0.22, 0, 0), mat=m_chrome, segs=10))
    objs.append(add_cylinder("ForkR", 0.028, 0.64, (0.12, 0.68, 0.62), rot=(-0.22, 0, 0), mat=m_chrome, segs=10))
    objs.append(add_cylinder("Handlebar", 0.024, 0.68, (0, 0.48, 1.04), rot=(0, math.pi / 2, 0), mat=m_dark, segs=10))
    objs.append(add_box("DashCluster", (0.24, 0.12, 0.10), (0, 0.52, 1.06), rot=(-0.35, 0, 0), mat=m_dark, bevel=0.02))
    # Exhaust pipe
    objs.append(add_cylinder("Exhaust", 0.055, 0.62, (0.26, -0.52, 0.34), rot=(math.pi / 2 - 0.14, 0, 0), mat=m_chrome, segs=12))
    # Seat
    objs.append(add_box("Seat", (0.38, 0.72, 0.14), (0, -0.14, 0.76), mat=m_seat, bevel=0.05, color=(0.15, 0.14, 0.14)))
    # Rear rack & metallic thermal delivery box
    objs.append(add_box("Rack", (0.40, 0.42, 0.05), (0, -0.78, 0.74), mat=m_dark, bevel=0.01))
    objs.append(add_box("DeliveryBox", (0.56, 0.54, 0.52), (0, -0.82, 1.03), mat=m_box, bevel=0.04, color=(0.82, 0.84, 0.87)))
    objs.append(add_box("DeliveryStripe", (0.58, 0.56, 0.08), (0, -0.82, 1.03), mat=m_box_stripe, bevel=0.01, color=(0.95, 0.56, 0.10)))

    # Courier Rider (styled to match reference image: hi-vis reflective jacket, dark jeans, full-face helmet)
    objs.append(add_box("RiderPelvis", (0.34, 0.28, 0.18), (0, -0.14, 0.88), mat=m_jeans, bevel=0.05))
    objs.append(add_box("RiderTorso", (0.38, 0.26, 0.48), (0, -0.06, 1.18), rot=(0.24, 0, 0), mat=m_jacket, bevel=0.06))
    objs.append(add_box("RiderVest", (0.40, 0.28, 0.20), (0, -0.06, 1.18), rot=(0.24, 0, 0), mat=m_vest, bevel=0.03))
    # Legs
    for sx in (-0.16, 0.16):
        objs.append(add_box(f"Thigh_{sx}", (0.14, 0.36, 0.14), (sx, 0.06, 0.80), rot=(-0.28, 0, 0), mat=m_jeans, bevel=0.04))
        objs.append(add_box(f"Shin_{sx}", (0.12, 0.14, 0.42), (sx, 0.18, 0.54), rot=(0.15, 0, 0), mat=m_jeans, bevel=0.03))
        objs.append(add_box(f"Boot_{sx}", (0.13, 0.24, 0.10), (sx, 0.20, 0.37), mat=m_dark, bevel=0.02))
    # Arms reaching to handlebars
    for sx in (-0.24, 0.24):
        objs.append(add_box(f"Arm_{sx}", (0.12, 0.46, 0.12), (sx * 1.05, 0.22, 1.18), rot=(-0.48, 0, sx * 0.3), mat=m_jacket, bevel=0.03))
    # Helmet & visor
    objs.append(add_sphere("RiderHelmet", 0.175, (0, 0.04, 1.56), scale=(0.95, 1.08, 1.0), mat=m_helmet, segs=16))
    objs.append(add_box("HelmetVisor", (0.24, 0.12, 0.11), (0, 0.18, 1.56), mat=m_visor, bevel=0.03))

    bpy.context.view_layer.update()
    export_glb("courier_moto.glb")


# ---------------------------------------------------------
# 2. ISTANBUL YELLOW TAXI
# ---------------------------------------------------------
def build_istanbul_taxi():
    reset_scene()
    m_yellow = make_material("TaxiYellow", (0.96, 0.74, 0.06), roughness=0.28, metallic=0.2)
    m_glass = make_material("CarGlass", (0.12, 0.18, 0.24), roughness=0.08, metallic=0.6)
    m_dark = make_material("CarTrim", (0.11, 0.12, 0.14), roughness=0.6)
    m_tire = make_material("CarTire", (0.07, 0.07, 0.08), roughness=0.85)
    m_rim = make_material("CarRim", (0.78, 0.80, 0.84), roughness=0.25, metallic=0.8)
    m_head = make_material("CarHead", (1.0, 0.97, 0.86), roughness=0.1, emission=(1.0, 0.96, 0.84), emission_strength=2.0)
    m_tail = make_material("CarTail", (0.92, 0.10, 0.08), roughness=0.15, emission=(0.92, 0.10, 0.08), emission_strength=1.8)
    m_sign = make_material("TaxiSign", (1.0, 0.95, 0.55), roughness=0.2, emission=(1.0, 0.92, 0.45), emission_strength=1.5)

    # Wheels
    for wx in (-0.82, 0.82):
        for wy in (-1.28, 1.32):
            add_cylinder(f"Tire_{wx}_{wy}", 0.34, 0.24, (wx, wy, 0.34), rot=(0, math.pi / 2, 0), mat=m_tire, segs=16)
            add_cylinder(f"Rim_{wx}_{wy}", 0.20, 0.26, (wx, wy, 0.34), rot=(0, math.pi / 2, 0), mat=m_rim, segs=12)

    # Lower body
    add_box("Chassis", (1.82, 4.30, 0.68), (0, 0, 0.66), mat=m_yellow, bevel=0.08, color=(0.96, 0.74, 0.06))
    # Cabin
    add_box("Cabin", (1.58, 2.20, 0.62), (0, -0.14, 1.24), mat=m_yellow, bevel=0.08, color=(0.96, 0.74, 0.06))
    # Windows
    add_box("WindshieldF", (1.46, 0.12, 0.50), (0, 0.94, 1.22), rot=(-0.45, 0, 0), mat=m_glass, bevel=0.02)
    add_box("WindshieldR", (1.44, 0.12, 0.48), (0, -1.20, 1.22), rot=(0.45, 0, 0), mat=m_glass, bevel=0.02)
    add_box("SideGlass", (1.62, 1.72, 0.44), (0, -0.14, 1.24), mat=m_glass, bevel=0.02)
    # Bumpers & grille
    add_box("BumperF", (1.84, 0.22, 0.24), (0, 2.12, 0.42), mat=m_dark, bevel=0.04)
    add_box("BumperR", (1.84, 0.22, 0.24), (0, -2.12, 0.42), mat=m_dark, bevel=0.04)
    add_box("Grille", (0.86, 0.08, 0.24), (0, 2.15, 0.68), mat=m_dark, bevel=0.02)
    # Side checkered dark trim stripe
    add_box("TaxiStripe", (1.86, 3.60, 0.08), (0, 0, 0.68), mat=m_dark, bevel=0.01)
    # Roof TAKSİ sign
    add_box("TaxiSign", (0.52, 0.20, 0.16), (0, 0.08, 1.62), mat=m_sign, bevel=0.03)
    # Headlights & taillights
    for sx in (-0.64, 0.64):
        add_box(f"Head_{sx}", (0.34, 0.10, 0.18), (sx, 2.14, 0.72), mat=m_head, bevel=0.02)
        add_box(f"Tail_{sx}", (0.36, 0.10, 0.18), (sx, -2.14, 0.72), mat=m_tail, bevel=0.02)

    bpy.context.view_layer.update()
    export_glb("istanbul_taxi.glb")


# ---------------------------------------------------------
# 3. WHITE COMMERCIAL DELIVERY VAN
# ---------------------------------------------------------
def build_delivery_van():
    reset_scene()
    m_white = make_material("VanWhite", (0.91, 0.92, 0.94), roughness=0.35, metallic=0.1)
    m_accent = make_material("VanStripe", (0.16, 0.42, 0.74), roughness=0.4)
    m_glass = make_material("VanGlass", (0.12, 0.18, 0.24), roughness=0.1, metallic=0.55)
    m_dark = make_material("VanTrim", (0.14, 0.15, 0.16), roughness=0.65)
    m_tire = make_material("VanTire", (0.07, 0.07, 0.08), roughness=0.85)
    m_rim = make_material("VanRim", (0.74, 0.76, 0.78), roughness=0.3, metallic=0.75)
    m_head = make_material("VanHead", (1.0, 0.96, 0.85), roughness=0.1, emission=(1.0, 0.95, 0.82), emission_strength=1.8)
    m_tail = make_material("VanTail", (0.90, 0.12, 0.08), roughness=0.15, emission=(0.90, 0.12, 0.08), emission_strength=1.6)

    for wx in (-0.90, 0.90):
        for wy in (-1.45, 1.48):
            add_cylinder(f"Tire_{wx}_{wy}", 0.38, 0.26, (wx, wy, 0.38), rot=(0, math.pi / 2, 0), mat=m_tire, segs=16)
            add_cylinder(f"Rim_{wx}_{wy}", 0.22, 0.28, (wx, wy, 0.38), rot=(0, math.pi / 2, 0), mat=m_rim, segs=12)

    add_box("VanBody", (1.96, 4.70, 1.72), (0, -0.18, 1.24), mat=m_white, bevel=0.08, color=(0.91, 0.92, 0.94))
    add_box("VanHood", (1.90, 0.76, 0.84), (0, 2.28, 0.82), mat=m_white, bevel=0.07, color=(0.91, 0.92, 0.94))
    add_box("VanWindshield", (1.76, 0.14, 0.76), (0, 2.08, 1.56), rot=(-0.28, 0, 0), mat=m_glass, bevel=0.02)
    add_box("VanSideWin", (2.00, 0.95, 0.62), (0, 1.46, 1.54), mat=m_glass, bevel=0.02)
    add_box("VanStripe", (2.00, 4.40, 0.16), (0, -0.18, 0.86), mat=m_accent, bevel=0.01)
    add_box("BumperF", (1.98, 0.24, 0.28), (0, 2.62, 0.44), mat=m_dark, bevel=0.04)
    add_box("BumperR", (1.98, 0.24, 0.28), (0, -2.52, 0.44), mat=m_dark, bevel=0.04)
    for sx in (-0.70, 0.70):
        add_box(f"Head_{sx}", (0.34, 0.10, 0.20), (sx, 2.64, 0.82), mat=m_head, bevel=0.02)
        add_box(f"Tail_{sx}", (0.28, 0.10, 0.46), (sx, -2.52, 0.98), mat=m_tail, bevel=0.02)

    bpy.context.view_layer.update()
    export_glb("delivery_van.glb")


# ---------------------------------------------------------
# 4. ISTANBUL POLICE SEDAN
# ---------------------------------------------------------
def build_police_car():
    reset_scene()
    m_white = make_material("PolWhite", (0.94, 0.95, 0.97), roughness=0.28, metallic=0.15)
    m_blue = make_material("PolBlue", (0.08, 0.28, 0.68), roughness=0.32, metallic=0.25)
    m_glass = make_material("PolGlass", (0.10, 0.16, 0.22), roughness=0.08, metallic=0.6)
    m_dark = make_material("PolTrim", (0.11, 0.12, 0.14), roughness=0.6)
    m_tire = make_material("PolTire", (0.07, 0.07, 0.08), roughness=0.85)
    m_rim = make_material("PolRim", (0.78, 0.80, 0.84), roughness=0.25, metallic=0.8)
    m_red_l = make_material("BeaconRed", (1.0, 0.12, 0.12), roughness=0.1, emission=(1.0, 0.12, 0.12), emission_strength=3.0)
    m_blue_l = make_material("BeaconBlue", (0.12, 0.45, 1.0), roughness=0.1, emission=(0.12, 0.45, 1.0), emission_strength=3.0)

    for wx in (-0.82, 0.82):
        for wy in (-1.30, 1.34):
            add_cylinder(f"Tire_{wx}_{wy}", 0.34, 0.24, (wx, wy, 0.34), rot=(0, math.pi / 2, 0), mat=m_tire, segs=16)
            add_cylinder(f"Rim_{wx}_{wy}", 0.20, 0.26, (wx, wy, 0.34), rot=(0, math.pi / 2, 0), mat=m_rim, segs=12)

    add_box("Chassis", (1.84, 4.38, 0.68), (0, 0, 0.66), mat=m_white, bevel=0.08)
    add_box("BlueBelt", (1.87, 4.20, 0.24), (0, 0, 0.64), mat=m_blue, bevel=0.02)
    add_box("Cabin", (1.58, 2.22, 0.62), (0, -0.14, 1.24), mat=m_white, bevel=0.08)
    add_box("WindshieldF", (1.46, 0.12, 0.50), (0, 0.94, 1.22), rot=(-0.45, 0, 0), mat=m_glass, bevel=0.02)
    add_box("WindshieldR", (1.44, 0.12, 0.48), (0, -1.20, 1.22), rot=(0.45, 0, 0), mat=m_glass, bevel=0.02)
    add_box("SideGlass", (1.62, 1.72, 0.44), (0, -0.14, 1.24), mat=m_glass, bevel=0.02)
    add_box("BumperF", (1.86, 0.22, 0.24), (0, 2.16, 0.42), mat=m_dark, bevel=0.04)
    add_box("BumperR", (1.86, 0.22, 0.24), (0, -2.16, 0.42), mat=m_dark, bevel=0.04)
    # Roof lightbar
    add_box("LightbarBase", (1.06, 0.22, 0.07), (0, 0.04, 1.58), mat=m_dark, bevel=0.01)
    add_box("BeaconRed", (0.44, 0.18, 0.11), (-0.28, 0.04, 1.64), mat=m_red_l, bevel=0.02)
    add_box("BeaconBlue", (0.44, 0.18, 0.11), (0.28, 0.04, 1.64), mat=m_blue_l, bevel=0.02)

    bpy.context.view_layer.update()
    export_glb("police_car.glb")


# ---------------------------------------------------------
# 5. 112 EMERGENCY AMBULANCE
# ---------------------------------------------------------
def build_ambulance():
    reset_scene()
    m_white = make_material("AmbWhite", (0.96, 0.96, 0.97), roughness=0.30, metallic=0.1)
    m_red = make_material("AmbRed", (0.86, 0.10, 0.12), roughness=0.35)
    m_glass = make_material("AmbGlass", (0.12, 0.18, 0.24), roughness=0.1, metallic=0.55)
    m_dark = make_material("AmbTrim", (0.14, 0.15, 0.16), roughness=0.65)
    m_tire = make_material("AmbTire", (0.07, 0.07, 0.08), roughness=0.85)
    m_rim = make_material("AmbRim", (0.76, 0.78, 0.80), roughness=0.3, metallic=0.75)
    m_blue_l = make_material("AmbBeacon", (0.10, 0.48, 1.0), roughness=0.1, emission=(0.10, 0.48, 1.0), emission_strength=3.2)

    for wx in (-0.94, 0.94):
        for wy in (-1.52, 1.54):
            add_cylinder(f"Tire_{wx}_{wy}", 0.38, 0.26, (wx, wy, 0.38), rot=(0, math.pi / 2, 0), mat=m_tire, segs=16)
            add_cylinder(f"Rim_{wx}_{wy}", 0.22, 0.28, (wx, wy, 0.38), rot=(0, math.pi / 2, 0), mat=m_rim, segs=12)

    add_box("AmbBox", (2.06, 4.90, 1.88), (0, -0.22, 1.32), mat=m_white, bevel=0.08)
    add_box("AmbHood", (1.96, 0.80, 0.86), (0, 2.38, 0.82), mat=m_white, bevel=0.07)
    add_box("AmbWindshield", (1.80, 0.14, 0.78), (0, 2.16, 1.62), rot=(-0.26, 0, 0), mat=m_glass, bevel=0.02)
    add_box("AmbRedStripe", (2.10, 4.70, 0.28), (0, -0.22, 0.98), mat=m_red, bevel=0.01)
    add_box("AmbRedRoof", (2.04, 0.56, 0.22), (0, 1.86, 2.32), mat=m_red, bevel=0.04)
    add_box("AmbBeaconL", (0.36, 0.24, 0.16), (-0.64, 1.86, 2.46), mat=m_blue_l, bevel=0.03)
    add_box("AmbBeaconR", (0.36, 0.24, 0.16), (0.64, 1.86, 2.46), mat=m_blue_l, bevel=0.03)
    add_box("BumperF", (2.02, 0.24, 0.28), (0, 2.76, 0.44), mat=m_dark, bevel=0.04)
    add_box("BumperR", (2.08, 0.24, 0.28), (0, -2.66, 0.44), mat=m_dark, bevel=0.04)

    bpy.context.view_layer.update()
    export_glb("ambulance_112.glb")


# ---------------------------------------------------------
# 6. OTTOMAN MOSQUE SKYLINE LANDMARK
# ---------------------------------------------------------
def build_istanbul_mosque():
    reset_scene()
    m_stone = make_material("MosqueStone", (0.91, 0.88, 0.82), roughness=0.72)
    m_dome = make_material("MosqueDome", (0.44, 0.50, 0.56), roughness=0.42, metallic=0.35)
    m_gold = make_material("MosqueGold", (0.92, 0.76, 0.28), roughness=0.25, metallic=0.85)

    # Base terrace & prayer hall
    add_box("BaseTerrace", (34, 34, 3.0), (0, 0, 1.5), mat=m_stone, bevel=0.2, color=(0.91, 0.88, 0.82))
    add_box("MainHall", (24, 24, 12.0), (0, 0, 9.0), mat=m_stone, bevel=0.3, color=(0.91, 0.88, 0.82))
    # Central drum + main dome
    add_cylinder("MainDrum", 8.8, 3.5, (0, 0, 16.5), mat=m_stone, segs=24, color=(0.91, 0.88, 0.82))
    add_sphere("MainDome", 8.8, (0, 0, 18.0), scale=(1, 1, 0.78), mat=m_dome, segs=24, color=(0.44, 0.50, 0.56))
    add_cylinder("MainFinial", 0.25, 3.2, (0, 0, 25.8), mat=m_gold, segs=10, color=(0.92, 0.76, 0.28))

    # 4 Semi-domes
    for dx, dy in [(9.5, 0), (-9.5, 0), (0, 9.5), (0, -9.5)]:
        add_sphere(f"SemiDome_{dx}_{dy}", 4.6, (dx, dy, 14.5), scale=(1, 1, 0.72), mat=m_dome, segs=16, color=(0.44, 0.50, 0.56))

    # 4 Slender Minarets with balconies and spire cones
    for mx in (-14.5, 14.5):
        for my in (-14.5, 14.5):
            add_box(f"MinBase_{mx}_{my}", (2.6, 2.6, 8.0), (mx, my, 4.0), mat=m_stone, bevel=0.1)
            add_cylinder(f"MinShaft_{mx}_{my}", 0.88, 28.0, (mx, my, 22.0), mat=m_stone, segs=14)
            add_cylinder(f"MinBalc1_{mx}_{my}", 1.35, 0.7, (mx, my, 24.0), mat=m_stone, segs=14)
            add_cylinder(f"MinBalc2_{mx}_{my}", 1.25, 0.7, (mx, my, 31.5), mat=m_stone, segs=14)
            # Spire cone
            mesh = bpy.data.meshes.new(f"Spire_{mx}_{my}")
            obj = bpy.data.objects.new(f"Spire_{mx}_{my}", mesh)
            bpy.context.collection.objects.link(obj)
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.92, radius2=0.06, depth=6.2)
            bm.to_mesh(mesh)
            bm.free()
            obj.location = (mx, my, 39.1)
            obj.data.materials.append(m_dome)
            bake_vertex_ao_and_uv(obj, (0.44, 0.50, 0.56))

    bpy.context.view_layer.update()
    export_glb("istanbul_mosque.glb")


if __name__ == "__main__":
    build_courier_moto()
    build_istanbul_taxi()
    build_delivery_van()
    build_police_car()
    build_ambulance()
    build_istanbul_mosque()
    print("All Istanbul 3D GLB models built successfully!")
