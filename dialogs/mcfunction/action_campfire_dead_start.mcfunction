# Сгенерировано Prepare_class (CmdBlk)
# sites:tools/actions/scenarios/action_campfire_dead_start
$tag @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] add campfire_dead_burning
$execute at @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)},limit=1] run setblock ~ ~ ~ minecraft:campfire[lit=true]
$function sites:tools/actions/clip_start {clip:"muzzy_fruits",dur:1040,uid:$(uid),active_tag:"campfire_dead_clip_active"}
schedule function sites:tools/campfire/campfire_dead_stop 50s replace
