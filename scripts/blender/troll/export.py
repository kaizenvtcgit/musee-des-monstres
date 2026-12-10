import bpy
S='/tmp/claude-0/-home-user/d2b1631a-95a8-5d17-a588-e63f92cdcee3/scratchpad/troll/'
bpy.ops.wm.open_mainfile(filepath=S+'rig/anim.blend')
ao=bpy.data.objects['TrollRig']; ao.animation_data.action=None
for o in bpy.context.scene.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=S+'troll-anime.glb',export_format='GLB',export_animation_mode='NLA_TRACKS',
    export_image_format='JPEG',export_jpeg_quality=90,export_yup=True,use_selection=False)
