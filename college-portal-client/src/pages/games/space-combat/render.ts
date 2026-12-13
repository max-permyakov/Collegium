import { Combat, FIELD_HEIGHT, SHIP_Y } from './combat';

// Pixel grids are rasterized once. Each hull has a distinct silhouette at touch-screen sizes.
const shapes = {
  ship: [
    '       L       ', '      LWL      ', '      WTW      ', '     AWUWA     ',
    '   L WWWWW L   ', '  LW WUTUW WL  ', '  LWAWTUTWAWL  ', ' LWWWLULULWWWL ',
    'LWAWWWWAWWWWAWL', 'AWLLAWAAAWALLWA', 'ALL  LA AL  LLA',
  ],
  scout: [
    ' L         L ', ' LL   T   LL ', ' LAW LTL WAL ', '  LWATUTAWL  ',
    '   LWWTWWL   ', '    LAAAL    ', '   LL   LL   ',
  ],
  wing: [
    '  WW     WW  ', ' LWAAL LAAWL ', 'LWWAAATAAAWWL', 'LLLAATUTAALLL',
    '  LWWWTWWWL  ', '   ALAAALA   ', '   W     W   ',
  ],
  guard: [
    '   WWWWWWW   ', '  WAAATAAAW  ', ' WAAAWTWAAAW ', 'LWWALTUTLAWWL',
    'LLAWAATAAWALL', '  AWWLLLWWA  ', ' WW       WW ',
  ],
  seeker: [
    ' WW       WW ', ' AWL  W  LWA ', ' LWAALWLAAWL ', ' LLWATUTAWLL ',
    ' AWL WTW LWA ', ' AT  LAL  TA ', ' T    L    T ',
  ],
  prism: [
    '      T      ', '    LWTWL    ', '   LATUTAL   ', ' LWWTUUUTWWL ',
    'LAAWATUTAWAAL', 'LL  LWTWL  LL', '      T      ',
  ],
  comet: [
    '  WW WTW WW  ', ' WAAWWTWWAAW ', 'LAWAAATAAAWAL', 'LAAWATUTAWAAL',
    ' WAAWWTWWAAW ', ' LAAL   LAAL ', '  WL     LW  ',
  ],
  carrier: [
    '    WW           WW    ', '   WAAL   WWW   LAAW   ', '   WAAL  WAAAW  LAAW   ',
    '  WAWAWLLWTTTWLLWAWAW  ', ' WAAWAWWATUUUTAWWAWAAW ', 'LWWWWAAAATTTTTAAAAWWWWL',
    'LLAAWLLLLLWWWLLLLLWAALL', '   LAWWWWL L LWWWWAL   ', '    WL  LL   LL  LW    ',
  ],
  lancer: [
    '  WW               WW  ', '  LAW     TTT     WAL  ', '   LAW   WUUUW   WAL   ',
    '   LAAWLWTTTTTWLWAAL   ', '    LAAAATUUUTAAAAL    ', '   WLLWWAATTTAAWWLLW   ',
    '  WAAL  LAATAAL  LAAW  ', ' WLLL    LWUWL    LLLW ', ' WL       WTW       LW ',
    '           T           ',
  ],
  hive: [
    '  TT      WWW      TT  ', ' WTUL   WWAAAW   LUTW  ', ' WAAWWLWAAATAAAWLWWAAW ',
    ' LWLLAAAWATTTAWAAALLWL ', 'LWTWLLAWATUUUTAWALLWTWL', 'ATUTAWAWWATTTAWWAWATUTA',
    'LWTWLLAAAWATAWAAALLWTWL', '  L  WLLLWWWWWLLLW  L  ', '    WT   LAAAL   TW    ',
    '    T     LLL     T    ',
  ],
  tempest: [
    'W         WWW         W', 'AW      WWAAAW      WA ', 'LAWL   WAATUTAAW   LWAL',
    ' WAAWLWATTUUUTTAWLWAAW ', ' LWAWAAAWATTTAWAAAWAWL ', '  LWAWWAAAWTWAAAWWAWL  ',
    ' LWWWTLWWAAWAAWWLTWWWL ', ' AWUTT  LLAAALL  TTUWA ', ' WWL     WTTTW     LWW ',
    ' L       LTUTL       L ', '          LTL          ',
  ],
  nova: [
    '  W             T             W  ', '  AW     W     WUW     W     WA  ',
    '  LAW   WAL  WWTTTWW  LAW   WAL  ', ' LWWAWWLATWWWAATTTAAWWWTALWWAWWL ',
    ' LAWAAWWATTAAWTUUUTWAATTAWWAAWAL ', 'LWTUWTAAWATWATUUUUUTAWTAWAATWUTWL',
    ' LLTTTWAALWAAWTUUUTWAAWLAAWTTTLL ', '  LAAAWWLLAWAAATTTAAAWALLWWAAAL  ',
    '    LL T  LAWLLWTWLLWAL  T LL    ', '       W   WL WUTUW LW   W       ',
    '           L   WTW   L           ', '                T                ',
  ],
  dreadnought: [
    '     WW                   WW     ', '    WAAL      WWWWW      LAAW    ',
    '   WAAAWL   WWAAAAAWW   LWAAAW   ', '  WATUAAWLWWAAATTTAAAWWLWAAUTAW  ',
    ' WLATTTAAAWAAWTUUUTWAAWAAATTTALW ', 'LWWAAWWWAAALATUUUUUTALAAAWWWAAWWL',
    'LLAATTTALAAAWATTTTTAWAAALATTTAALL', ' LAWAAWLLLAAAWAAAAAWAAALLLWAAWAL ',
    '  LAAAL  LWWLLATTTALLWWL  LAAAL  ', '   WTW    WL  WUTUW  LW    WTW   ',
    '    T          WTW          T    ', '                T                ',
  ],
};

function sprite(rows: string[], colors: string[]) {
  const tile = document.createElement('canvas');
  tile.width = Math.max(...rows.map(row => row.length));
  tile.height = rows.length;
  const ctx = tile.getContext('2d')!;
  rows.forEach((row, y) => Array.from(row).forEach((key, x) => {
    if (key === ' ') return;
    ctx.fillStyle = colors['LAWUT'.indexOf(key)];
    ctx.fillRect(x, y, 1, 1);
  }));
  return tile;
}

export function makeRenderer(ctx: CanvasRenderingContext2D) {
  const ships = {
    ship: sprite(shapes.ship, ['#615775','#c59169','#fff0d3','#26698a','#99fff1']),
    scout: sprite(shapes.scout, ['#693e79','#b15a9c','#ffaad7','#ffffd9','#ffe684']),
    wing: sprite(shapes.wing, ['#515284','#8374c9','#ccbaff','#c8ffff','#67e3ed']),
    guard: sprite(shapes.guard, ['#783f60','#d27173','#ffbf93','#fff6bd','#ffe08b']),
    seeker: sprite(shapes.seeker, ['#413b82','#655eca','#aeaeff','#fffefa','#f887ef']),
    prism: sprite(shapes.prism, ['#792653','#db416d','#ffa3bb','#fff3ed','#ff664c']),
    comet: sprite(shapes.comet, ['#873956','#cc635d','#ffad63','#fff9d1','#ffe488']),
    hive: sprite(shapes.hive, ['#443975','#676aca','#c7b1ff','#fffddd','#fc79db']),
    tempest: sprite(shapes.tempest, ['#864062','#b65856','#ff9d67','#fff7ce','#ffdb62']),
    nova: sprite(shapes.nova, ['#522456','#ae4389','#ff93c4','#fffbea','#ff613b']),
    carrier: sprite(shapes.carrier, ['#504468','#a3699c','#f0b2cb','#fbffff','#84efe4']),
    lancer: sprite(shapes.lancer, ['#44366c','#8965bc','#d5aafa','#fffbea','#6ef5db']),
    dreadnought: sprite(shapes.dreadnought, ['#623c58','#c76664','#ffb18e','#fff6cf','#ffc759']),
  };
  const meteor = sprite([
    '   WWWA  ', '  WWAALL ', ' WAAWWAAL', 'WALAAAWAL', 'WALLAALLA',
    ' WAAAALAL', ' LAALLLA ', '   LLL   ',
  ], ['#873c52','#d26a48','#ffdb8d','#fff8ec','#ffbe6a']);
  const missile = sprite([
    ' W L W ', ' LWTWL ', '  ATA  ', '  TUT  ', '  WTW  ', '   W   ',
  ], ['#b73798','#d24abe','#ffdafa','#ffffff','#ff79dc']);
  const stars = Array.from({length: 48}, () => ({ x: Math.random(), y: Math.random() * FIELD_HEIGHT, speed: 4 + Math.random() * 14 }));
  return (g: Combat) => {
    ctx.clearRect(0, 0, g.width, FIELD_HEIGHT);
    ctx.imageSmoothingEnabled = false;
    for (const s of stars) {
      ctx.fillStyle = s.speed > 13 ? '#aaa2b9' : '#655e80';
      ctx.fillRect(Math.floor(s.x * g.width), (s.y + g.elapsed * s.speed) % FIELD_HEIGHT, 1, s.speed > 13 ? 2 : 1);
    }
    ctx.fillStyle = '#afa4cb35';
    for (let x = 0; x < g.width; x += 10) ctx.fillRect(x, SHIP_Y + 18, 4, 1);
    for (const strike of g.strikes) {
      if (strike.warning > 0) {
        ctx.fillStyle = '#ff795d2b';
        ctx.fillRect(strike.x - 12, 0, 24, FIELD_HEIGHT);
        ctx.fillStyle = '#ffba90';
        const gap = 11 * strike.warning / .95;
        ctx.fillRect(strike.x - gap - 1, SHIP_Y - 36, 2, 20);
        ctx.fillRect(strike.x + gap - 1, SHIP_Y - 36, 2, 20);
        for (let y = 0; y < FIELD_HEIGHT; y += 14) {
          ctx.fillRect(strike.x - 12, y, 1, 7);
          ctx.fillRect(strike.x + 11, y, 1, 7);
        }
      } else {
        ctx.fillStyle = '#ff7b5ca3'; ctx.fillRect(strike.x - 12, 0, 24, FIELD_HEIGHT);
        ctx.fillStyle = '#fff2bf'; ctx.fillRect(strike.x - 5, 0, 10, FIELD_HEIGHT);
      }
    }
    for (const e of g.enemies) {
      const tile = ships[e.kind];
      const x = Math.round(e.x), y = Math.round(e.y);
      const width = Math.round(tile.width * g.enemyScale), height = Math.round(tile.height * g.enemyScale);
      ctx.drawImage(tile, x - width / 2, y - height / 2, width, height);
      if (e === g.boss && g.core) {
        const r = 6 + Math.sin(g.elapsed * 9) * 2;
        ctx.fillStyle = '#ff4c81';
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        ctx.fillStyle = '#fff8c7';
        ctx.fillRect(x - 4, y - 4, 8, 8);
      }
      if (e.hp < e.maxHp && e !== g.boss) {
        ctx.fillStyle = '#483c58';
        ctx.fillRect(x - 9, y - height / 2 - 4, 18, 2);
        ctx.fillStyle = '#ffc594';
        ctx.fillRect(x - 9, y - height / 2 - 4, 18 * e.hp / e.maxHp, 2);
      }
    }
    if (!(g.invincible && Math.floor(g.invincible * 10) % 2)) {
      const x = Math.round(g.x), flame = 3 + Math.floor(g.elapsed * 16) % 4;
      for (const dx of [-5, 5]) {
        ctx.fillStyle = '#d67671';
        ctx.fillRect(x + dx - 2, SHIP_Y + 8, 4, flame + 4);
        ctx.fillStyle = '#ffe4a3';
        ctx.fillRect(x + dx - 1, SHIP_Y + 8, 2, flame);
      }
      ctx.drawImage(ships.ship, x - 15, SHIP_Y - 12, 30, 22);
    }
    if (g.charges > 0) {
      ctx.strokeStyle = '#86f9d9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(g.x, SHIP_Y, 19, 17, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (g.beamFlash > 0) {
      ctx.globalAlpha = g.beamFlash * 5;
      ctx.fillStyle = '#b290ff91'; ctx.fillRect(g.beamX - 6, 0, 12, SHIP_Y - 10);
      ctx.fillStyle = '#fcf2ff'; ctx.fillRect(g.beamX - 1.5, 0, 3, SHIP_Y - 10);
      ctx.globalAlpha = 1;
    }
    for (const b of g.bolts) {
      if (b.origin) {
        ctx.fillStyle = '#ffc67e'; ctx.fillRect(b.x - 2, b.y - 2, 4, 4);
        continue;
      }
      ctx.fillStyle = '#55e1f04d'; ctx.fillRect(b.x - 3 - g.caliber, b.y, 6 + 2 * g.caliber, 12);
      ctx.fillStyle = '#a7fff5'; ctx.fillRect(b.x - 1 - g.caliber, b.y, 2 + 2 * g.caliber, 8);
    }
    for (const b of g.hostile) {
      if (b.kind) {
        const rock = b.kind === 'meteor';
        const r = rock ? 9 : 5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(-Math.atan2(b.vx, b.vy));
        ctx.fillStyle = rock ? '#ff813e66' : '#f64bbc66';
        ctx.fillRect(-r * .7, -r * 3.2, r * 1.4, r * 3.2);
        ctx.fillStyle = rock ? '#ffb448' : '#ff81da';
        ctx.fillRect(-r * .35, -r * (3 + Math.sin(g.elapsed * 21)), r * .7, r * 4);
        if (rock) {
          ctx.rotate(g.elapsed * 3);
          ctx.drawImage(meteor, -10, -9, 20, 18);
        } else ctx.drawImage(missile, -7, -6, 14, 12);
        ctx.restore();
        continue;
      }
      ctx.fillStyle = '#ff756b66'; ctx.fillRect(b.x - 3, b.y - 7, 6, 10);
      ctx.fillStyle = '#ff9c87'; ctx.fillRect(b.x - 2, b.y - 3, 4, 7);
      ctx.fillStyle = '#fff0bd'; ctx.fillRect(b.x - 1, b.y + 1, 2, 3);
    }
    for (const p of g.sparks) {
      ctx.globalAlpha = Math.min(1, p.life * 5);
      ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;
  };
}
