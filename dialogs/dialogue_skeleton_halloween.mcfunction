# Сгенерировано Prepare_class (Dialogs)
# dialogue_skeleton_halloween
data remove storage sites:talker render
execute if data storage sites:talker ctx{stage:0,opt:0} run data modify storage sites:talker render set value {line:"{\"text\":\"I'm scared. I'm here alone. It's dark here.\",\"color\":\"yellow\"}",o1:"I'll bring you a lantern.",o2:"Scared as in spooky?",o3:"Scared as in funny?",o4:"Ay,Ay! Allardyce it is."}
$execute if data storage sites:talker ctx{stage:0,opt:1} run scoreboard players set @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] talker_stage 1
execute if data storage sites:talker ctx{stage:0,opt:1} run data modify storage sites:talker render set value {line:"{\"text\":\"Bring it.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
$execute if data storage sites:talker ctx{stage:0,opt:2} run scoreboard players set @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] talker_stage 2
execute if data storage sites:talker ctx{stage:0,opt:2} run data modify storage sites:talker render set value {line:"{\"text\":\"Spooky! Spooky!\",\"color\":\"yellow\"}",o1:"",o2:"Wow!",o3:"",o4:""}
$execute if data storage sites:talker ctx{stage:0,opt:3} run scoreboard players set @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] talker_stage 3
execute if data storage sites:talker ctx{stage:0,opt:3} run data modify storage sites:talker render set value {line:"{\"text\":\"Yes. Strange that the jaw dropped.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
$execute if data storage sites:talker ctx{stage:0,opt:4} run tag @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] add request_skeleton_halloween_tp
$execute if data storage sites:talker ctx{stage:0,opt:4} run function sites:tools/talker/talker_exit {uid:$(uid)}
execute if data storage sites:talker ctx{stage:0,opt:4} run return 0
execute if data storage sites:talker ctx{stage:1,opt:0} run data modify storage sites:talker render set value {line:"{\"text\":\"Bring it.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
$execute if data storage sites:talker ctx{stage:1,opt:2} run function sites:tools/talker/talker_exit {uid:$(uid)}
execute if data storage sites:talker ctx{stage:1,opt:2} run return 0
execute if data storage sites:talker ctx{stage:1,opt:1} run data modify storage sites:talker render set value {line:"{\"text\":\"Bring it.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:1,opt:3} run data modify storage sites:talker render set value {line:"{\"text\":\"Bring it.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:1,opt:4} run data modify storage sites:talker render set value {line:"{\"text\":\"Bring it.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:2,opt:0} run data modify storage sites:talker render set value {line:"{\"text\":\"Spooky! Spooky!\",\"color\":\"yellow\"}",o1:"",o2:"Wow!",o3:"",o4:""}
$execute if data storage sites:talker ctx{stage:2,opt:2} run function sites:tools/talker/talker_exit {uid:$(uid)}
execute if data storage sites:talker ctx{stage:2,opt:2} run return 0
execute if data storage sites:talker ctx{stage:2,opt:1} run data modify storage sites:talker render set value {line:"{\"text\":\"Spooky! Spooky!\",\"color\":\"yellow\"}",o1:"",o2:"Wow!",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:2,opt:3} run data modify storage sites:talker render set value {line:"{\"text\":\"Spooky! Spooky!\",\"color\":\"yellow\"}",o1:"",o2:"Wow!",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:2,opt:4} run data modify storage sites:talker render set value {line:"{\"text\":\"Spooky! Spooky!\",\"color\":\"yellow\"}",o1:"",o2:"Wow!",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:3,opt:0} run data modify storage sites:talker render set value {line:"{\"text\":\"Yes. Strange that the jaw dropped.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
$execute if data storage sites:talker ctx{stage:3,opt:2} run function sites:tools/talker/talker_exit {uid:$(uid)}
execute if data storage sites:talker ctx{stage:3,opt:2} run return 0
execute if data storage sites:talker ctx{stage:3,opt:1} run data modify storage sites:talker render set value {line:"{\"text\":\"Yes. Strange that the jaw dropped.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:3,opt:3} run data modify storage sites:talker render set value {line:"{\"text\":\"Yes. Strange that the jaw dropped.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
execute if data storage sites:talker ctx{stage:3,opt:4} run data modify storage sites:talker render set value {line:"{\"text\":\"Yes. Strange that the jaw dropped.\",\"color\":\"yellow\"}",o1:"",o2:"Exit",o3:"",o4:""}
execute if data storage sites:talker render.line run data modify storage sites:talker render.uid set from storage sites:talker ctx.uid
execute if data storage sites:talker render.line run data modify storage sites:talker render.name set from storage sites:talker ctx.name
execute if data storage sites:talker render.line run data modify storage sites:talker render.opt_color set value "red"
$execute if data storage sites:talker render.line if data storage sites:talker registry."$(uid)".opt_color run data modify storage sites:talker render.opt_color set from storage sites:talker registry."$(uid)".opt_color
execute if data storage sites:talker render.line run function sites:tools/talker/talker_render with storage sites:talker render
