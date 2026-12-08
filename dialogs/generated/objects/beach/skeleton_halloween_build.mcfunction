# ============================================================
# sites:beach/skeleton_halloween_build (МАКРОС)
# Сгенерировано Prepare_class (CmdBlk).
# ============================================================

$execute positioned $(x) $(y) $(z) align xyz run summon minecraft:skeleton ~0.5 ~ ~0.5 {NoAI:1b,Silent:1b,Invulnerable:1b,PersistenceRequired:1b,Rotation:[$(yaw)f,0f],Tags:["talker","talker_$(name)"]}

function sites:tools/talker/talker_build with storage sites:talker build
