# ============================================================
# sites:beach/skeleton_halloween_place (МАКРОС)
# Сгенерировано Prepare_class (CmdBlk). Декорация: entity.
# ============================================================

scoreboard players add #next talker_uid 1

$data modify storage sites:talker build set value {name:"$(name)",title:"$(title)",x:$(x),y:$(y),z:$(z),ox:$(ox),oy:$(oy),oz:$(oz),facing:"$(facing)",yaw:0,title_y:2.2,msg_y:2.8,hint:'{"text":"[RMB] talk","color":"gray","italic":true}',opt_color:"red",btn_x:0.5,btn_y:0.0,btn_z:0.5,btn_w:0.9,btn_h:2.0}

$function sites:beach/skeleton_halloween_remove {name:"$(name)"}

execute store result storage sites:talker build.uid int 1 run scoreboard players get #next talker_uid

execute if data storage sites:talker build{facing:"WEST"} run data modify storage sites:talker build.yaw set value 90
execute if data storage sites:talker build{facing:"west"} run data modify storage sites:talker build.yaw set value 90
execute if data storage sites:talker build{facing:"NORTH"} run data modify storage sites:talker build.yaw set value 180
execute if data storage sites:talker build{facing:"north"} run data modify storage sites:talker build.yaw set value 180
execute if data storage sites:talker build{facing:"EAST"} run data modify storage sites:talker build.yaw set value 270
execute if data storage sites:talker build{facing:"east"} run data modify storage sites:talker build.yaw set value 270

function sites:beach/skeleton_halloween_build with storage sites:talker build
