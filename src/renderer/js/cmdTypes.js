window.CmdTypes = {
  cmd_img: {
    colorKey: 'fontCreateImg',
    buildCommand(token, context) {
      return `/image create /${context.owner}/${context.serverFolder}/${token.file} ${token.scale}`;
    }
  },
  cmd_del: {
    colorKey: 'fontSpark',
    editable: false,
    buildCommand() {
      return '/images delete';
    }
  },
  cmd_tp: {
    colorKey: 'fontTP',
    buildCommand(token) {
      return `/tp ${token.target || '@p'} ${token.coords}`;
    }
  },
  cmd_clip: {
    colorKey: 'fontPlay',
    buildCommand(token, context) {
      const duration = context.clipDurations?.get(token.name);
      const dur = Number(duration) > 0 ? Number(duration) : 72000;
      return `/execute as @p at @e[type=armor_stand,limit=1,sort=nearest,tag=operator,distance=..10] run function fmanny:tvblock/playclip_ver2s {c: ${token.name}, dur: ${dur}}`;
    }
  },
  cmd_clip_stop: {
    colorKey: 'fontSpark',
    editable: false,
    buildCommand(token) {
      return `/execute as @p at @e[type=armor_stand,limit=1,sort=nearest,tag=operator,distance=..10] run function fmanny:tvblock/stopclip_1s {c: ${token.name}}`;
    }
  },
  cmd_clipv: {
    colorKey: 'fontPlay',
    buildCommand(token, context) {
      const duration = context.clipDurations?.get(token.name);
      const dur = Number(duration) > 0 ? Number(duration) : 72000;
      return `/clip play ${token.name} ${token.coords} ${dur}`;
    }
  },
  cmd_clipv_stop: {
    colorKey: 'fontSpark',
    editable: false,
    buildCommand(token) {
      return `/clip stop ${token.name} ${token.coords}`;
    }
  }
};
