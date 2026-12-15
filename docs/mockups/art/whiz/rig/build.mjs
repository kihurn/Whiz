// Layered Whiz for Figma and rigging. Every moving part is one named <g>.
// Run: node build.mjs  -> whiz-rig.svg (with line art), whiz-rig-flat.svg (no outlines),
// components/whiz-rig.ts (flat, for the app) and ../animated.html (preview of the app animation)
import { readFileSync, writeFileSync } from 'node:fs';

const C = {
  fur: '#F2A950', furShade: '#E0883B', furLine: '#7A3C1B', pink: '#FFAB8B', pinkShade: '#EC8B6F', muzzle: '#FFD18E', pad: '#EA8060',
  robe: '#663F87', robeShade: '#53316F', robeLine: '#3A1E50', trim: '#A77DCB', trimShade: '#865CA8',
  dark: '#4C2715', eye: '#FFF4E0', moon: '#FFC800', wood: '#A0683A', woodShade: '#7F4E2A', woodLine: '#4F2A12', gold: '#FFCF5C',
};

function build(lined, app = false, peek = '') {
  const fill = (d, c) => `<path d="${d}" fill="${c}"/>`;
  // Outline of a silhouette: only in the lined version.
  const edge = (d, c, w = 14) => lined ? `<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  const soft = { [C.furLine]: C.furShade, [C.robeLine]: C.robeShade };
  const inner = (d, c, w = 14) => line(d, lined ? c : soft[c], w);
  // A line that is part of the drawing itself (mouth, glasses): in both versions.
  const line = (d, c, w) => `<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const oval = (x, y, rx, ry, c, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"${extra}/>`;
  // Fold mark that tapers from width a to width b along a curve.
  const fold = ([x1, y1], [cx, cy], [x2, y2], a, b, c) => {
    if (!lined) c = soft[c];
    const at = (dx, dy, w) => { const l = Math.hypot(dx, dy); return [(-dy / l) * w / 2, (dx / l) * w / 2]; };
    const n = (v) => Math.round(v * 10) / 10;
    const [ax, ay] = at(cx - x1, cy - y1, a), [mx, my] = at(x2 - x1, y2 - y1, (a + b) / 2), [bx, by] = at(x2 - cx, y2 - cy, b);
    return fill(`M${n(x1 + ax)} ${n(y1 + ay)}Q${n(cx + mx)} ${n(cy + my)} ${n(x2 + bx)} ${n(y2 + by)}A${b / 2} ${b / 2} 0 0 0 ${n(x2 - bx)} ${n(y2 - by)}Q${n(cx - mx)} ${n(cy - my)} ${n(x1 - ax)} ${n(y1 - ay)}A${a / 2} ${a / 2} 0 0 0 ${n(x1 + ax)} ${n(y1 + ay)}z`, c);
  };
  // Tapered end of an outline: lined version only, or it would stick out of the flat silhouette.
  const taper = (...a) => lined ? fold(...a) : '';
  // Joint positions, read by rig-tester.html (and by whoever rigs it).
  const PIVOT = { head: [1050, 1200], 'hat-front': [1010, 720], 'hat-cone': [1010, 720], 'hat-back': [1010, 720], eyelids: [1069, 860], 'front-mug': [1245, 1325], 'front-magnifier': [1245, 1325], wrist: [1510, 1270], 'star-float': [1570, 975], 'body-all': [1030, 1870], shadow: [1030, 1874], 'ear-left': [760, 700], 'ear-right': [1290, 690], 'arm-left': [840, 1320], 'arm-right': [1245, 1325], wand: [1510, 1270], tail: [740, 1705] };
  const g = (id, ...body) => {
    const inside = body.flat().filter(Boolean).join('\n');
    if (!app) return `<g id="${id}"${PIVOT[id] ? ` data-pivot="${PIVOT[id]}"` : ''}>\n${inside}\n</g>`;
    // App: classes, since several Whizzes can share a page. Joints get two layers so an emote (e-) adds to the idle (w-).
    const at = PIVOT[id] ? ` style="transform-origin:${PIVOT[id][0]}px ${PIVOT[id][1]}px"` : '';
    return at ? `<g class="e-${id}"${at}><g class="w-${id}"${at}>${inside}</g></g>` : `<g class="w-${id}">${inside}</g>`;
  };
  const glow = (id, radius) => {
    const c = `<circle cx="1640" cy="884" r="${radius}" fill="url(#glow)"/>`;
    return app ? `<g class="w-glow" style="transform-origin:1640px 884px">${c}</g>` : g(id, c);
  };
  // Extra expressions: exported at 0% opacity, shown by the animation.
  const hidden = (id, ...body) => app ? g(id, ...body) : g(id, ...body).replace('<g ', '<g opacity="0" ');
  const star = (x, y, rx, ry) => fill(`M${x - 5} ${y - ry + 5}Q${x} ${y - ry - 5} ${x + 5} ${y - ry + 5}C${x + rx * .16} ${y - ry * .3} ${x + rx * .3} ${y - ry * .16} ${x + rx - 5} ${y - 5}Q${x + rx + 5} ${y} ${x + rx - 5} ${y + 5}C${x + rx * .3} ${y + ry * .16} ${x + rx * .16} ${y + ry * .3} ${x + 5} ${y + ry - 5}Q${x} ${y + ry + 5} ${x - 5} ${y + ry - 5}C${x - rx * .16} ${y + ry * .3} ${x - rx * .3} ${y + ry * .16} ${x - rx + 5} ${y + 5}Q${x - rx - 5} ${y} ${x - rx + 5} ${y - 5}C${x - rx * .3} ${y - ry * .16} ${x - rx * .16} ${y - ry * .3} ${x - 5} ${y - ry + 5}z`, C.gold);

  // --- tail
  const tailLow = 'C392 1585 415 1597 450 1596C490 1596 505 1620 525 1660C550 1715 600 1753 668 1753C710 1753 740 1742 775 1730L800 1690';
  const tailD = `M800 1670L700 1672C640 1676 610 1640 590 1590C565 1530 530 1491 470 1490C420 1490 392 1520 391 1550${tailLow}`;
  const tail = g('tail', fill(tailD + 'z', C.fur), fill(`M391 1550${tailLow}L650 1674C652 1690 640 1702 610 1700C570 1695 545 1655 525 1620C505 1580 480 1566 440 1566C415 1566 400 1560 391 1550z`, C.furShade), edge(tailD, C.furLine));

  // --- legs and body
  const legL = 'M795 1700L804 1795C782 1805 772 1825 774 1842C778 1862 800 1876 850 1877C910 1877 945 1862 955 1840C962 1825 968 1800 974 1770L990 1700';
  const legR = 'M1066 1700C1082 1770 1084 1800 1092 1828C1102 1856 1140 1868 1195 1870C1245 1870 1280 1858 1281 1828C1282 1806 1266 1793 1248 1786L1264 1700';
  const legs = g('legs',
    g('leg-left', fill(legL + 'z', C.fur), fill('M795 1700L803 1783C850 1792 910 1800 969 1797L990 1700z', C.furShade), edge(legL, C.furLine), fold([813, 1830], [798, 1845], [804, 1866], 7, 9, C.furLine), fold([858, 1836], [846, 1850], [852, 1870], 7, 9, C.furLine)),
    g('leg-right', fill(legR + 'z', C.fur), fill('M1066 1700C1082 1770 1084 1800 1092 1828C1099 1848 1116 1859 1138 1865C1112 1838 1110 1800 1120 1780C1130 1768 1142 1780 1160 1784C1190 1786 1220 1782 1249 1778L1264 1700z', C.furShade), edge(legR, C.furLine), fold([1202, 1828], [1218, 1842], [1212, 1862], 7, 9, C.furLine), fold([1249, 1822], [1268, 1835], [1262, 1852], 7, 9, C.furLine)));
  const body = g('body', fill('M940 1100L1220 1100L1180 1715C1110 1738 1040 1740 980 1733z', C.furShade), fill('M1015 1258C1060 1272 1110 1270 1145 1256L1078 1324z', C.fur),
    fill('M1085 1515C1100 1580 1112 1650 1115 1690C1114 1708 1060 1722 1015 1724C1045 1660 1072 1580 1085 1515z', C.fur), taper([985, 1733], [1065, 1740], [1114, 1717], 13, 5, C.furLine));

  // --- robe
  const rimL = 'C1082 1420 1060 1580 1008 1735C1000 1768 1000 1771 970 1771C850 1770 730 1735 676 1675C668 1665 684 1645 697 1622';
  const rimR = 'C1095 1440 1130 1600 1152 1745C1155 1760 1165 1762 1185 1761C1250 1758 1320 1730 1348 1698C1356 1688 1352 1680 1350 1668';
  const sideL = 'C730 1555 748 1500 765 1440', sideR = 'C1340 1610 1320 1530 1304 1455';
  const robe = g('robe',
    g('robe-left', fill(`M1078 1318${rimL}${sideL}L745 1226L800 1185L960 1235z`, C.robe), fill('M830 1398L765 1440C748 1500 730 1555 697 1622L690 1637L745 1672C770 1590 810 1500 830 1398z', C.robeShade),
      fill(`M1078 1318${rimL}L692 1637C760 1695 860 1718 950 1719C962 1718 962 1712 966 1700C1010 1580 1036 1440 1040 1330z`, C.trim), fill('M692 1637C712 1655 728 1665 745 1672L728 1718C705 1700 680 1685 676 1675C670 1665 682 1650 692 1637z', C.trimShade), edge(`M1078 1318${rimL}${sideL}L770 1250`, C.robeLine)),
    g('robe-right', fill(`M1080 1318${rimR}${sideR}L1290 1200L1150 1230z`, C.robe), fill(`M1080 1318${rimR}L1341 1652C1305 1685 1255 1704 1208 1708C1198 1708 1198 1702 1196 1690C1170 1560 1135 1430 1116 1325z`, C.trim), edge(`M1080 1318${rimR}${sideR}L1294 1250`, C.robeLine)));

  // --- arms: sleeve opening, paw, then the sleeve itself. The shoulder end tucks under the collar.
  const cuffL = 'C610 1370 634 1260 618 1175', cuffR = 'C1418 1300 1424 1400 1464 1478';
  const pawL = 'M606 1190C600 1165 604 1140 592 1129C578 1116 556 1122 550 1140L546 1152C540 1125 515 1118 500 1126C485 1133 478 1145 482 1160C462 1156 450 1172 454 1188C457 1200 464 1205 472 1206C452 1210 450 1235 464 1248C480 1265 510 1272 536 1276L604 1334';
  const sleeveLTop = 'M618 1175C650 1180 690 1210 750 1228C800 1240 840 1262 866 1298', sleeveLLow = 'M815 1425C760 1450 680 1455 600 1444C560 1436 540 1430 560 1412';
  const pawOpen = [fill(pawL + 'L650 1330L650 1196L618 1178z', C.fur), fill('M460 1240C480 1265 510 1272 536 1276L604 1334L622 1215C600 1262 592 1276 572 1274C550 1258 500 1256 460 1240z', C.furShade),
      oval(539, 1208, 25, 29, C.pad, ' transform="rotate(22 539 1208)"'), edge(pawL, C.furLine), fold([502, 1176], [494, 1162], [482, 1160], 7, 11, C.furLine), fold([490, 1212], [478, 1204], [464, 1205], 7, 11, C.furLine), fold([547, 1168], [546, 1160], [547, 1148], 7, 11, C.furLine)];
  const armLeft = g('arm-left',
    fill('M535 1280C522 1350 530 1405 556 1430L600 1430L630 1320z', C.robeShade), edge('M535 1280C522 1350 530 1405 560 1432', C.robeLine),
    g('paw-left', ...pawOpen),
    g('sleeve-left', fill(`${sleeveLTop}L900 1330L860 1400L815 1425C760 1450 680 1455 600 1444C560 1436 540 1430 560 1412${cuffL}z`, C.robe), fill('M590 1384C680 1405 770 1405 830 1397L815 1425C760 1450 680 1455 600 1444z', C.robeShade),
      fill(`M618 1175C640 1178 655 1190 670 1202C678 1290 658 1380 622 1446L600 1444C560 1436 540 1430 560 1412${cuffL}z`, C.trim), fill('M590 1380C610 1386 630 1392 648 1394C640 1414 632 1430 622 1446L600 1444C560 1436 540 1430 560 1412C572 1402 582 1392 590 1380z', C.trimShade),
      edge(`M560 1412${cuffL}`, C.robeLine), edge('M618 1175C650 1180 690 1210 752 1228', C.robeLine), fold([752, 1228], [826, 1246], [868, 1300], 14, 4, C.robeLine), edge('M748 1446C700 1451 650 1451 600 1444C560 1436 540 1430 560 1412', C.robeLine), taper([748, 1446], [786, 1440], [816, 1423], 14, 5, C.robeLine)));

  const handBack = 'M1432 1370C1425 1290 1440 1225 1470 1200C1495 1185 1520 1195 1526 1212C1545 1198 1575 1200 1586 1225C1592 1240 1588 1252 1584 1262C1592 1290 1584 1330 1560 1348C1545 1360 1525 1364 1505 1366';
  const wandD = 'M1624 884C1632 868 1655 872 1652 892C1642 940 1622 985 1600 1040L1588 1085C1596 1080 1606 1084 1607 1098C1606 1116 1578 1138 1566 1168C1550 1230 1530 1300 1505 1378C1500 1396 1480 1394 1464 1388C1452 1382 1452 1372 1456 1362C1480 1300 1505 1240 1520 1180C1535 1130 1540 1090 1546 1050C1556 1020 1580 995 1590 970C1605 940 1612 912 1624 884z';
  const thumb = 'M1462 1240C1462 1252 1472 1262 1488 1261C1512 1260 1530 1242 1526 1216C1522 1194 1495 1186 1470 1200';
  const fingers = 'M1526 1216C1545 1198 1575 1200 1586 1225C1592 1240 1588 1252 1584 1262C1592 1290 1584 1330 1560 1348C1550 1356 1540 1360 1530 1361';
  const sleeveRTop = 'M1270 1210C1330 1245 1385 1232 1436 1218C1450 1214 1452 1220 1446 1230';
  const wandArt = [glow('wand-glow', 100), fill(wandD, C.wood), fill('M1588 1085C1596 1080 1606 1084 1607 1098C1606 1116 1578 1138 1566 1168C1550 1230 1530 1300 1505 1378C1500 1390 1492 1393 1484 1392C1510 1300 1535 1220 1545 1160C1552 1120 1570 1110 1588 1085z', C.woodShade), fill('M1628 890C1634 878 1646 880 1644 894C1640 912 1632 935 1624 952C1620 930 1622 910 1628 890z', '#C98F4E'), edge(wandD, C.woodLine, 12), glow('tip-glow', 62),
      g('magic-fx', g('star-1', star(1697, 760, 54, 65)), g('star-2', star(1771, 876, 38, 45)), g('star-3', star(1706, 983, 30, 36)))];
  // Everything else Whiz can hold. Drawn around the closed paw at 1510,1270 so the fingers wrap each handle.
  const starPath = (cx, cy, R, q) => {
    const pt = (k, rad) => [cx + rad * Math.sin(k * Math.PI / 5), cy - rad * Math.cos(k * Math.PI / 5)].map((v) => Math.round(v));
    return 'M' + Array.from({ length: 10 }, (_, k) => pt(k, k % 2 ? R * q : R).join(' ')).join('L') + 'z';
  };
  const round = (d, c, w) => `<path d="${d}" fill="${c}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`;
  const mugArt = [line('M1566 1212C1484 1204 1484 1336 1566 1326', '#EAD3AC', 26), fill('M1552 1176H1728V1318Q1728 1376 1670 1376H1610Q1552 1376 1552 1318z', '#EAD3AC'), fill('M1566 1176H1690C1692 1260 1682 1320 1650 1364H1612Q1566 1364 1566 1318z', '#FFF8EE'),
      fill('M1552 1240H1728V1300H1552z', C.trim), oval(1640, 1176, 88, 20, '#EAD3AC'), oval(1640, 1178, 72, 13, '#8A5A3A')];
  const magnifierArt = [line('M1492 1376L1566 1124', '#8C583A', 34), line('M1560 1146L1572 1106', C.gold, 36),
      `<circle cx="1606" cy="996" r="104" fill="#DCEEFF" fill-opacity=".8" stroke="#8C583A" stroke-width="26"/>`, line('M1548 978C1554 950 1574 930 1600 926', '#FFFFFF', 15)];
  const held = app ? [
    g('prop-magnifier', ...magnifierArt),
    g('prop-mug', `<g transform="translate(-30 23)">`, ...mugArt,
      g('steam', g('wisp-1', line('M1610 1130C1588 1100 1632 1080 1610 1046', '#D9CFC0', 14)), g('wisp-2', line('M1670 1126C1648 1092 1692 1066 1670 1026', '#D9CFC0', 14))), '</g>'),
  ] : [];
  const opening = [fill('M1425 1340L1520 1350C1518 1430 1505 1490 1455 1489z', C.robeShade), edge('M1520 1350C1518 1430 1505 1490 1462 1489', C.robeLine)];
  const pawBack = [fill(handBack + 'L1402 1366L1402 1240L1446 1224L1470 1202z', C.fur), fill('M1424 1290C1440 1330 1460 1345 1470 1340L1460 1372L1432 1370z', C.furShade), edge(handBack, C.furLine)];
  const fingersFront = [fill(fingers + 'C1500 1350 1500 1318 1516 1300C1506 1280 1508 1262 1526 1250z', C.fur), fill(thumb + 'z', C.fur), inner(thumb, C.furLine, lined ? 14 : 9), edge(fingers, C.furLine), inner('M1564 1250C1545 1240 1515 1250 1512 1270C1510 1285 1520 1297 1546 1296', C.furLine, 10), inner('M1518 1300C1500 1310 1500 1338 1526 1344', C.furLine, 10)];
  const cuffArt = [fill('M1264 1325C1290 1390 1350 1415 1430 1418L1464 1478L1470 1488C1420 1490 1360 1478 1306 1458z', C.robeShade),
      fill(`M1395 1229C1410 1226 1425 1221 1436 1218C1450 1214 1452 1220 1446 1230${cuffR}L1470 1488C1445 1489 1425 1486 1405 1482C1366 1400 1363 1300 1395 1229z`, C.trim), fill('M1379 1412C1395 1416 1415 1418 1440 1416C1446 1438 1454 1458 1464 1478L1470 1488C1445 1489 1425 1486 1405 1482C1394 1460 1385 1436 1379 1412z', C.trimShade)];
  // The star floats above an open palm, so it gets the left paw mirrored instead of the closed one.
  const glint = 'M-40 -220L0 -220L-100 220L-140 220z';
  // On the top layer, in a second arm-right group so it follows the arm.
  const starArt = app ? g('arm-right', g('star-hold', g('star-float', `<circle cx="1570" cy="975" r="225" fill="url(#glow)"/>`, g('star-hover', round(starPath(1570, 975, 138, .52), '#FFC800', 36),
    `<g clip-path="url(#whiz-star)"><g transform="translate(1570 975)">${g('glint', fill(glint, '#FFFFFF'))}</g></g>`)))) : '';
  const palm = app ? g('palm-right', `<g transform="translate(2060 45) scale(-1 1)">`, ...pawOpen, '</g>') : '';
  const armRight = g('arm-right',
    ...opening, g('paw-right', ...pawBack), palm,
    g('wand', app ? [g('prop-wand', wandArt), ...held] : wandArt),
    g('fingers-right', ...fingersFront),
    g('sleeve-right', fill(`${sleeveRTop}${cuffR}L1470 1488C1420 1490 1360 1478 1306 1458L1240 1440C1190 1420 1172 1380 1174 1330C1176 1270 1210 1215 1270 1210z`, C.robe), ...cuffArt,
      edge(`M1446 1230${cuffR}`, C.robeLine), edge(sleeveRTop, C.robeLine), edge('M1468 1488C1420 1490 1360 1478 1306 1458', C.robeLine), fold([1262, 1320], [1276, 1390], [1306, 1458], 5, 14, C.robeLine)),
    // The can hangs in front of the sleeve, with the fingers drawn again over its handle.
    app ? g('can-slot', g('wand', g('prop-wateringCan', '<g transform="translate(30 0)">', line('M1484 1400C1476 1232 1640 1232 1634 1400', '#4AA6E6', 24), line('M1640 1512C1704 1500 1728 1450 1746 1392', '#4AA6E6', 34),
      fill('M1456 1390H1650Q1666 1390 1664 1407L1648 1545Q1645 1568 1622 1568H1484Q1461 1568 1458 1545L1442 1407Q1440 1390 1456 1390z', '#6BC4FF'),
      fill('M1600 1390H1650Q1666 1390 1664 1407L1648 1545Q1645 1568 1622 1568H1560C1590 1520 1602 1460 1600 1390z', '#4AA6E6'), line('M1482 1430L1492 1500', '#B5E2FF', 14),
      oval(1752, 1384, 46, 17, '#6BC4FF', ' transform="rotate(20 1752 1384)"'), '</g>')), ...fingersFront) : '');

  // --- the same arm in front of the face, for sip and inspect. At rest it lines up with the arm behind, so the swap is invisible.
  const frontSleeve = [fill(`M1285 1222C1335 1243 1388 1231 1436 1218C1450 1214 1452 1220 1446 1230${cuffR}L1470 1488C1420 1490 1360 1478 1306 1458C1262 1440 1240 1380 1250 1320C1254 1280 1268 1245 1285 1222z`, C.robe), ...cuffArt];
  const frontArm = (id, ...art) => app ? g(id, ...opening, ...pawBack, ...art) : '';
  const frontMug = frontArm('front-mug', ...frontSleeve, g('wrist', '<g transform="translate(-30 23)">', ...mugArt, '</g>'), ...fingersFront);
  // Through the lens the eye looks bigger. It is turned back upright because the glass is held at an angle.
  const bigEye = app ? g('big-eye', '<g transform="rotate(46 1606 996)">', `<circle cx="1606" cy="996" r="92" fill="${C.fur}"/>`, oval(1606, 996, 74, 84, C.eye), oval(1598, 1004, 60, 70, C.dark), oval(1616, 972, 17, 18, C.eye), '</g>') : '';
  const frontMagnifier = frontArm('front-magnifier', g('wrist', ...magnifierArt, bigEye, line('M1536 978C1542 944 1566 922 1596 916', '#FFFFFF', 13)), ...fingersFront, ...frontSleeve);

  // --- thinking: the free paw comes up under the chin
  const think = app ? g('think-arm', fill('M780 1228C712 1258 682 1360 704 1440C720 1510 800 1550 850 1524C910 1490 955 1390 977 1281L863 1219C850 1260 830 1300 806 1330z', C.robe), fill('M704 1440C720 1510 800 1550 850 1524C880 1507 906 1474 927 1434C880 1470 780 1490 704 1440z', C.robeShade),
    inner('M812 1318C800 1346 788 1366 774 1384', C.robeLine, 9), fill('M863 1219L977 1281C972 1308 966 1326 958 1344L836 1280C848 1260 856 1242 863 1219z', C.trim), fill('M858 1226C846 1186 862 1156 886 1156C892 1132 926 1126 938 1146C956 1132 986 1146 984 1172C1004 1184 1004 1222 982 1254L966 1282z', C.fur), line('M858 1226C846 1186 862 1156 886 1156C892 1132 926 1126 938 1146C956 1132 986 1146 984 1172C1004 1184 1004 1222 982 1254L'.replace(/L.*$/, ''), C.furLine, 10), inner('M888 1158C882 1172 884 1184 890 1194M938 1148C932 1164 934 1178 940 1188', C.furLine, 9)) : '';
  const dots = app ? g('think-dots', [[1612, 704, 17], [1674, 622, 24], [1752, 524, 33]].map(([x, y, rad], k) => g(`dot-${k + 1}`, oval(x, y, rad, rad, '#FFC800')))) : '';

  // --- collar
  const collarL = 'M760 1170C728 1190 724 1214 735 1222', collarR = 'M1280 1165C1310 1190 1308 1210 1298 1222';
  const collar = g('collar',
    fill(`${collarL}C800 1228 960 1275 1056 1337L1078 1322C1050 1275 1000 1245 960 1228L900 1100z`, C.trimShade), fill('M781 1230C785 1220 800 1225 830 1232C920 1250 1000 1265 1030 1285C1055 1300 1070 1310 1078 1322L1056 1337C980 1294 880 1262 800 1238C785 1236 780 1234 781 1230z', C.trim),
    fill(`${collarR}C1230 1255 1150 1285 1104 1335L1080 1322C1110 1280 1150 1240 1200 1215L1220 1100z`, C.trimShade), fill('M1292 1180C1300 1200 1290 1212 1266 1224C1200 1255 1140 1280 1104 1335L1080 1322C1110 1285 1190 1240 1240 1215C1265 1200 1285 1190 1292 1180z', C.trim),
    edge(collarL, C.robeLine), edge(collarR, C.robeLine), edge('M955 1225C1000 1245 1050 1275 1078 1320C1105 1280 1130 1250 1165 1230', C.robeLine, 13),
    fold([735, 1222], [935, 1268], [1056, 1337], 14, 6, C.robeLine), fold([1298, 1222], [1160, 1270], [1104, 1335], 14, 6, C.robeLine));

  // --- book, held open in front of the chest by both paws. Replaces the two normal arms.
  const cradleArm = [fill('M780 1228C712 1258 682 1360 704 1440C720 1504 768 1546 822 1556L900 1440C872 1400 880 1330 900 1280z', C.robe), fill('M704 1440C720 1504 768 1546 822 1556L846 1520C790 1508 742 1470 704 1440z', C.robeShade),
    inner('M900 1290C878 1340 874 1396 896 1434', C.robeLine, 9), fill('M822 1556C796 1552 772 1540 752 1522L840 1408C856 1430 876 1446 900 1452z', C.trim)].join('');
  // Only the paws sit over the cover, fingers folded round its outer edge.
  const bookPaw = fill('M792 1448C806 1428 850 1426 866 1440C884 1444 886 1466 874 1474C888 1480 888 1504 874 1510C884 1520 878 1540 860 1542C836 1552 798 1548 788 1528C776 1504 778 1470 792 1448z', C.fur) + inner('M874 1474C862 1478 850 1478 840 1474M874 1510C862 1512 850 1512 840 1508', C.furLine, 8);
  const mirror = (x) => `<g transform="translate(2070 0) scale(-1 1)">${x}</g>`;
  // Whiz reads it, so we see the cover and spine, with the page tops above the rim.
  const pages = 'M1035 1372C985 1336 905 1326 842 1340V1420H1035z';
  const coverL = 'M1035 1400L838 1368Q824 1368 824 1382V1560Q824 1574 838 1573C905 1556 975 1562 1035 1596z';
  const halfBook = fill(pages, '#F3E9D2') + line('M856 1354C920 1344 980 1354 1035 1388', '#D9C9A6', 7) + round(coverL, '#FFC800', 16) + fill(coverL, '#5B3A82') + line('M1004 1424L856 1400V1538C910 1528 960 1532 1004 1550z', '#FFC800', 7);
  const cradle = app ? g('cradle', cradleArm, mirror(cradleArm), fill('M1018 1580H1052V1672L1035 1654L1018 1672z', '#FFC800'), g('page', fill('M1035 1380C1080 1318 1150 1300 1216 1312V1400H1035z', '#FFFDF6'), line('M1060 1362C1100 1326 1150 1314 1200 1320', '#D9C9A6', 6)), halfBook, mirror(halfBook),
    fill('M1021 1394H1049V1598H1021z', '#462A68'), fill('M1150 1440A40 40 0 1 0 1176 1508A34 34 0 1 1 1150 1440z', C.moon), fill(star(930, 1478, 34, 40).match(/d="([^"]+)"/)[1], C.moon), bookPaw, mirror(bookPaw)) : '';
  const drop = 'M0 -30C14 -8 22 4 22 16A22 22 0 0 1 -22 16C-22 4 -14 -8 0 -30z';
  const water = app ? g('water', [[1692, 1572], [1736, 1556], [1714, 1596]].map(([x, y], k) => `<g transform="translate(${x} ${y})">${g(`drop-${k + 1}`, fill(drop, '#8CD3FF'))}</g>`)) : '';

  // --- head
  const crown = 'M690 720C715 640 742 530 762 424L752 418C720 432 690 444 660 443C615 442 575 410 556 383C543 364 550 352 570 353C595 355 622 364 645 353C668 340 715 260 790 205C825 180 852 172 876 172C930 172 990 218 1045 276C1110 345 1160 430 1210 515C1235 560 1255 605 1275 650L1280 690C1100 660 860 680 700 730L690 720z';
  const brimTop = 'M441 930C445 880 545 800 640 745C760 675 930 625 1090 625C1260 625 1430 690 1520 735C1570 762 1587 775 1587 793';
  // The logo has no shoulders to hide the low left side of the brim, so there it curves up instead.
  const underLeft = peek ? 'C1200 970 800 985 640 958C560 945 441 950 441 930z' : 'C1200 970 900 1000 640 997C560 995 441 985 441 930z';
  const hatBack = g('hat-back',
    g('brim-under', fill(`${brimTop}C1587 830 1520 875 1400 912${underLeft}`, C.robeShade), edge(`${brimTop}C1587 830 1520 875 1400 912${underLeft}`, C.robeLine)));
  const hatCone = g('hat-cone', g('cone', fill(crown, C.robe), fill('M815 312C806 380 800 440 810 500C822 560 840 625 895 645L840 690L690 720C715 640 742 530 762 424L752 418C720 432 690 444 660 443C615 442 575 410 556 383C590 400 625 412 660 408C705 402 735 365 748 330L768 358C785 345 800 325 815 312z', C.robeShade),
      fold([817, 312], [776, 345], [770, 405], 4, 18, C.robeLine), fold([749, 330], [744, 375], [762, 412], 4, 13, C.robeLine), taper([630, 374], [642, 368], [652, 352], 7, 10, C.robeLine), fold([872, 538], [800, 548], [745, 592], 4, 13, C.robeLine), taper([1133, 520], [1190, 522], [1222, 550], 4, 12, C.robeLine), edge(crown, C.robeLine)),
    g('moon', fill('M1022 378C955 372 914 420 914 476C914 535 958 572 1012 572C1058 572 1092 545 1102 508C1104 500 1098 500 1094 505C1080 518 1064 524 1044 524C1002 524 974 492 974 456C974 425 992 402 1024 388C1030 384 1028 379 1022 378z', C.moon)));

  const earL = 'M628 800C612 690 614 600 637 560C650 540 670 540 700 552C750 570 805 612 858 662';
  const earR = 'M1236 536C1270 510 1305 494 1332 494C1362 494 1376 540 1382 590C1388 660 1382 740 1362 800';
  const earLeft = g('ear-left', fill(earL + 'L860 800z', C.fur), fill('M668 587C648 640 642 690 652 750L790 700C750 640 710 600 668 587z', C.pink), fill('M680 595C702 630 712 655 706 672C698 695 698 715 700 735L782 690C755 645 725 610 680 595z', C.pinkShade),
      fill('M782 690C750 668 725 666 719 676C716 686 735 697 760 712z', C.fur), edge('M782 686C752 668 725 666 719 676C716 686 735 697 755 708', C.furLine, 9), fold([664, 583], [730, 600], [780, 688], 10, 7, C.furLine), edge(earL, C.furLine));
  const earRight = g('ear-right', fill(earR + 'L1200 760L1180 560z', C.fur), fill('M1335 533C1300 565 1275 600 1262 632L1290 740L1352 760C1362 680 1356 580 1335 533z', C.pink), fill('M1335 533C1300 565 1275 600 1262 632L1298 650C1308 610 1325 560 1335 533z', C.pinkShade),
      edge('M1272 626C1295 611 1311 614 1306 625C1303 634 1296 640 1288 644', C.furLine, 9), taper([1337, 534], [1300, 558], [1262, 628], 10, 7, C.furLine), edge(earR, C.furLine));

  const faceL = lined ? 'M646 815C664 860 668 905 640 960C622 995 624 1012 654 1042L634 1062C650 1105 690 1150 760 1186C830 1218 910 1232 985 1236' : 'M646 815C664 860 668 905 645 955C622 1000 622 1045 645 1080C680 1125 720 1162 775 1190C840 1219 910 1232 985 1236';
  const faceR = lined ? 'M1124 1230C1200 1216 1260 1192 1300 1160C1350 1122 1392 1070 1414 1030C1420 1012 1410 1002 1396 997L1420 972C1400 930 1388 890 1378 850L1358 780' : 'M1124 1230C1200 1216 1260 1192 1300 1160C1350 1122 1392 1070 1412 1030C1424 1004 1420 975 1408 945C1394 910 1386 880 1378 850L1358 780';
  const brows = [line('M856 803Q882 776 914 787', C.furLine, 13), line('M1202 769Q1230 760 1253 780', C.furLine, 13)];
  const face = g('face', fill(`${faceL}L1124 1230${faceR.slice('M1124 1230'.length)}L1312 690C1150 630 800 650 646 815z`, C.furShade),
    fill(`M702 850C800 795 1000 752 1180 752C1270 752 1330 765 1358 780L1378 850C${lined ? '1388 890 1400 930 1420 972L1396 997C1410 1002 1420 1012 1414 1030' : '1386 880 1394 910 1408 945C1420 975 1424 1004 1412 1030'}C1360 1115 1270 1207 1035 1207C850 1207 690 1120 688 1040C660 1000 665 990 680 930C688 890 692 865 702 850z`, C.fur),
    oval(1080, 1056, 117, 94, C.muzzle), edge(faceL.replace('C830 1218 910 1232 985 1236', 'C800 1205 840 1216 880 1224'), C.furLine), edge(faceR.replace('M1124 1230C1200 1216 1260 1192', 'M1215 1204C1250 1190 1278 1177'), C.furLine), taper([880, 1224], [935, 1234], [990, 1235], 14, 5, C.furLine), taper([1215, 1204], [1170, 1222], [1120, 1229], 14, 5, C.furLine), taper([677, 824], [660, 855], [655, 900], 5, 13, C.furLine), taper([1320, 730], [1348, 765], [1366, 812], 6, 13, C.furLine));
  const whiskers = g('whiskers', line('M578 1045Q640 1026 720 1038', C.furLine, 9), line('M612 1125Q670 1090 730 1077', C.furLine, 9), line('M1368 997Q1420 982 1480 983', C.furLine, 9), line('M1362 1038Q1420 1040 1465 1065', C.furLine, 9));
  const eyes = g('eyes', oval(900, 945, 64, 75, C.eye), oval(1238, 931, 62, 74, C.eye));
  const pupils = g('pupils', g('pupil-left', oval(920, 957, 52, 62, C.dark), oval(933, 930, 13, 14, C.eye)), g('pupil-right', oval(1219, 937, 49, 59, C.dark), oval(1231, 911, 13, 14, C.eye)));
  // Kept at 0% opacity so the blink is ready to animate; Figma keeps the layer.
  const eyelids = hidden('eyelids', `${oval(902, 946, 76, 86, C.fur)}\n${oval(1238, 931, peek ? 92 : 74, 84, C.fur)}\n${line('M846 968Q902 900 958 968', C.dark, 18)}\n${line('M1184 952Q1238 886 1292 952', C.dark, 18)}`);
  const nose = 'M1056 996C1060 984 1122 980 1128 992C1132 1006 1110 1026 1092 1032C1074 1026 1052 1010 1056 996z';
  const mouth = g('mouth', line('M1093 1034V1062C1080 1095 1020 1098 1007 1058M1093 1062C1105 1092 1155 1085 1164 1053', C.furLine, 13));
  const mouthOpen = hidden('mouth-open', fill('M1010 1056C1040 1082 1070 1080 1093 1062C1116 1080 1146 1076 1162 1052C1168 1100 1136 1144 1092 1144C1046 1144 1008 1104 1010 1056z', '#8E3324'), fill('M1046 1124C1058 1100 1126 1098 1138 1120C1126 1138 1110 1144 1092 1144C1072 1144 1056 1138 1046 1124z', '#F58F78'),
    line('M1093 1034V1062C1070 1080 1040 1082 1010 1056C1008 1104 1046 1144 1092 1144C1136 1144 1168 1100 1162 1052C1146 1076 1116 1080 1093 1062', C.furLine, 12));
  const blush = hidden('blush', oval(772, 1066, 52, 32, '#EC7A5C', ' opacity=".55"'), oval(1340, 1034, 48, 32, '#EC7A5C', ' opacity=".55"'));
  const noseG = g('nose', fill(nose, '#F58F78'), line(nose, C.furLine, 12));
  const glasses = g('glasses', `<circle cx="900" cy="947" r="115" stroke="${C.dark}" stroke-width="14"/>`, `<circle cx="1248" cy="925" r="111" stroke="${C.dark}" stroke-width="14"/>`,
    line('M1014 938C1045 905 1105 900 1138 928M784 938L660 916C645 914 636 922 634 938', C.dark, 14), line('M770 936L780 938M1364 902L1373 899', C.dark, 23));
  const brimLow = 'C1490 735 1330 708 1180 708C960 711 740 780 610 828C540 850 480 880 441 930';
  const brimFront = `${brimTop.replace('C1570 762 1587 775 1587 793', 'C1552 751 1572 764 1580 776')}${brimLow}`;
  const hatFront = g('hat-front', fill(brimFront + 'z', C.robe), fill('M441 930C445 880 545 800 640 745C680 721 725 700 775 680C720 715 690 745 665 808L610 828C540 850 480 880 441 930z', C.robeShade), lined ? edge(brimFront + 'z', C.robeLine) : line('M812 671C905 640 1000 625 1090 625C1160 625 1225 636 1272 648', C.robeShade, 9));
  const head = g('head', hatBack, earRight, hatCone, earLeft, face, blush, whiskers, g('brows', brows), eyes, pupils, eyelids, mouth, mouthOpen, noseG, glasses, hatFront);

  // The logo: head only, looking up a little, with one of three expressions.
  if (peek) {
    const open = [eyes, g('pupils', ...[[912, 942], [1227, 922]].map(([x, y]) => oval(x, y, 51, 61, C.dark) + oval(x + 15, y - 27, 17, 18, C.eye)))];
    const shut = (x, y) => line(`M${x - 58} ${y + 26}Q${x} ${y - 46} ${x + 58} ${y + 26}`, C.dark, 20);
    const cheeks = oval(772, 1066, 56, 34, '#EC7A5C', ' opacity=".6"') + oval(1340, 1040, 50, 34, '#EC7A5C', ' opacity=".6"');
    const look = {
      cheeky: [...brows, ...open, mouth],
      happy: [...brows, cheeks, shut(900, 944), shut(1246, 922), mouth],
      wink: [line('M846 806Q882 758 928 782', C.furLine, 14), line('M1202 788Q1232 782 1256 798', C.furLine, 13), open.join('').replace(/<ellipse cx="(1238|1227|1242)"[^>]*>/g, ''), shut(1246, 928),
        line('M1093 1034V1062C1080 1092 1036 1094 1016 1068M1093 1062C1106 1100 1162 1096 1176 1052M1165 1049Q1178 1046 1188 1055', C.furLine, 13)],
    }[peek];
    const parts = [hatBack, earRight, hatCone, earLeft, face, ...look, ...(app ? [eyelids] : []), noseG, glasses, hatFront];
    if (!app) return parts.join('');
    // Animated peek: the head is cut at the card's edge (y 1115), and one paw hangs over it.
    const paw = g('peek-paw', fill('M1442 1112C1442 1064 1472 1042 1510 1042C1549 1042 1578 1064 1578 1112V1146C1578 1182 1552 1194 1510 1194C1468 1194 1442 1182 1442 1146z', C.fur),
      fill('M1442 1140V1146C1442 1182 1468 1194 1510 1194C1552 1194 1578 1182 1578 1146V1140C1574 1166 1550 1176 1510 1176C1470 1176 1446 1166 1442 1140z', C.furShade), line('M1487 1148V1184M1533 1148V1184', C.furShade, 11));
    return `<defs><clipPath id="whiz-peek-cut"><path d="M0-400H2400V1115H0z"/></clipPath></defs><g clip-path="url(#whiz-peek-cut)">${g('duck', g('head', ...parts))}</g>${paw}`;
  }

  if (app) return `<defs><radialGradient id="whiz-glow"><stop stop-color="#FFD766" stop-opacity=".75"/><stop offset="1" stop-color="#FFD766" stop-opacity="0"/></radialGradient><radialGradient id="whiz-shadow"><stop offset=".35" stop-color="#6B4423" stop-opacity=".26"/><stop offset="1" stop-color="#6B4423" stop-opacity="0"/></radialGradient><clipPath id="whiz-star"><path d="${starPath(1570, 975, 146, .54)}"/></clipPath></defs>${g('shadow', '<ellipse cx="1030" cy="1874" rx="360" ry="42" fill="url(#whiz-shadow)"/>')}${g('body-all', tail, legs, body, robe, armLeft, armRight, collar, cradle, head, think, frontMug, frontMagnifier, water, dots, starArt)}`.replaceAll('url(#glow)', 'url(#whiz-glow)').replaceAll('\n', '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048" fill="none">
<defs><radialGradient id="glow"><stop stop-color="#FFD766" stop-opacity=".75"/><stop offset="1" stop-color="#FFD766" stop-opacity="0"/></radialGradient></defs>
<g id="whiz">
${[tail, legs, body, robe, armLeft, armRight, collar, head].join('\n')}
</g>
</svg>
`;
}

writeFileSync(new URL('./whiz-rig.svg', import.meta.url), build(true));
writeFileSync(new URL('./whiz-rig-flat.svg', import.meta.url), build(false));

const rig = build(false, true);
const components = new URL('../../../../../components/', import.meta.url);
writeFileSync(new URL('whiz-rig.ts', components), `// Generated by docs/mockups/art/whiz/rig/build.mjs. Edit that file, not this one.\nexport const WHIZ_RIG = ${JSON.stringify(rig)};\n// Only the head, for peeking over the top of a card.\nexport const WHIZ_PEEK = ${JSON.stringify(build(false, true, 'cheeky'))};\n`);

// Preview page: same artwork and same stylesheet as the app. Only the taps and timers copy whiz-mascot.tsx.
const css = readFileSync(new URL('whiz-mascot.module.css', components), 'utf8').replace(/:global\(([^)]+)\)/g, '$1') + readFileSync(new URL('quiz-progress.module.css', components), 'utf8');
const svg = (pose, size, flip, prop = 'wand') => `<svg class="rig" data-pose="${pose}" data-prop="${prop}"${flip ? ' data-flip' : ''} viewBox="370 150 1450 1770" width="${size}" fill="none" aria-hidden="true">${rig}</svg>`;
writeFileSync(new URL('../animated.html', import.meta.url), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Whiz, animated</title>
<style>
body { margin: 0; padding: 32px 20px; background: #FAF9F5; color: #3C3C3C; font: 16px/1.5 "Plus Jakarta Sans", system-ui, sans-serif; }
main { max-width: 1080px; margin: auto; }
h1 { font: 900 26px Nunito, system-ui, sans-serif; margin: 0 0 4px; }
h2 { font: 800 17px Nunito, system-ui, sans-serif; margin: 12px 0 0; }
p { margin: 0; color: #75736C; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 32px 24px; margin-top: 28px; }
figure { margin: 0; text-align: center; }
.body { transform-origin: bottom center; cursor: pointer; display: inline-block; }
.buttons { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 32px; }
h3 { font: 800 14px Nunito, system-ui, sans-serif; margin: 14px 0 6px; } h3 + .buttons { margin-top: 0; }
.section { margin-top: 48px; font-size: 20px; }
.stage { display: flex; gap: 32px; align-items: end; flex-wrap: wrap; margin-top: 16px; } .stage > :last-child { flex: 1 1 320px; }
.quiz { max-width: 390px; margin-top: 8px; } .quiz .buttons { margin-top: 18px; }
button[aria-pressed=true] { border-color: #48B84E; color: #2C7A30; } button:disabled { opacity: .4; cursor: default; }
button { font: 800 15px Nunito, system-ui, sans-serif; min-height: 44px; padding: 0 18px; border: 2px solid #E5E3DC; border-bottom-width: 4px; border-radius: 12px; background: #fff; color: inherit; cursor: pointer; }
.small { display: flex; gap: 28px; align-items: end; margin-top: 28px; }
${css}
</style>
<main>
<h1>Whiz, animated</h1>
<p>Whiz idles when left alone. Tap any Whiz, or use the buttons to play a move on the first Whiz.</p>
<div class="grid">
${[['cheerful', 'Bare wand. Waves, flicks the wand or tilts now and then'], ['reviving', 'Raises, then sweeps toward a plant on the right'], ['reviving', 'Mirrored, for a plant on the left', true], ['celebrating', 'Three hops, then a light bounce'], ['encouraging', 'Bare wand. Nods, waves or flicks the wand']].map(([p, t, flip]) => `<figure><div class="body" data-for="${p}">${svg(p, 190, flip)}</div><h2>${p}</h2><p>${t}</p></figure>`).join('\n')}
</div>
<h2 class="section">Try it</h2>
<div class="stage"><div class="body" data-for="cheerful" id="hero">${svg('cheerful', 190)}</div><div class="body" id="hero-small" data-for="cheerful">${svg('cheerful', 76)}</div>
<div><h3>Holding</h3><div class="buttons">${['wand', 'wateringCan', 'book', 'magnifier', 'star', 'mug'].map((p) => `<button data-hold="${p}" aria-pressed="${p === 'wand'}">${p}</button>`).join('')}</div>
<h3>Move</h3><div class="buttons">${['greet', 'wave', 'flick', 'tilt', 'nod', 'think', 'sip', 'inspect'].map((e) => `<button data-play="${e}">${{ greet: 'tap', think: 'thinking' }[e] ?? e}</button>`).join('')}</div>
<h3>Pose</h3><div class="buttons">${['cheerful', 'reviving', 'celebrating', 'encouraging', 'thinking'].map((p) => `<button data-hero-pose="${p}" aria-pressed="${p === 'cheerful'}">${p === 'celebrating' ? 'celebrate' : p}</button>`).join('')}</div><p>Moves that do not suit what Whiz holds are greyed out.</p></div></div>
<h2 class="section">Quiz progress and streaks</h2>
<div class="quiz"><div id="progress"></div><div class="buttons"><button data-answer="1">Right answer</button><button data-answer="0">Wrong answer</button><button id="restart">Start over</button></div></div>
<div class="small"><div class="body" data-for="cheerful">${svg('cheerful', 76)}</div><div class="body" data-for="reviving">${svg('reviving', 80)}</div><p>Map sizes, 76 and 80 px</p></div>
</main>
<script>
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = (q) => [...document.querySelectorAll(q)];
const play = (rig, emote) => { if (still) return; delete rig.dataset.emote; rig.getBoundingClientRect(); rig.dataset.emote = emote; clearTimeout(rig.t); rig.t = setTimeout(() => delete rig.dataset.emote, LONG[emote] || 1900); };
const LONG = { think: 2800, sip: 2400, inspect: 2400 };
const FIDGETS = { cheerful: ['wave', 'flick', 'tilt', 'sip'], encouraging: ['nod', 'wave', 'flick', 'inspect'] };
const headOnly = (rig) => ['wateringCan', 'mug', 'book'].includes(rig.dataset.prop);
const ONLY = { flick: 'wand', sip: 'mug', inspect: 'magnifier' };
const allowed = (rig, move) => ONLY[move] ? ONLY[move] === rig.dataset.prop : move === 'think' ? rig.dataset.prop !== 'book' : move !== 'wave' || !headOnly(rig);
const tap = (body) => {
  const rig = body.firstElementChild;
  if (FIDGETS[rig.dataset.pose]) play(rig, headOnly(rig) ? 'nod' : 'greet');
  if (!still) body.animate([{ transform: 'none' }, { transform: 'scale(1.08, .92)' }, { transform: 'scale(.94, 1.06)' }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2, .8, .3, 1)' });
};
for (const body of $$('.body')) {
  const rig = body.firstElementChild;
  (function next() { setTimeout(() => { const moves = (FIDGETS[rig.dataset.pose] || []).filter((m) => allowed(rig, m)); if (moves.length) play(rig, moves[Math.floor(Math.random() * moves.length)]); next(); }, 4000 + Math.random() * 5000); })();
  body.onclick = () => tap(body);
}
const heroes = $$('#hero, #hero-small');
const press = (list, on) => list.forEach((b) => b.setAttribute('aria-pressed', b === on));
for (const b of $$('[data-play]')) b.onclick = () => heroes.forEach((h) => b.dataset.play === 'greet' ? tap(h) : play(h.firstElementChild, b.dataset.play));
for (const b of $$('[data-hold]')) b.onclick = () => {
  press($$('[data-hold]'), b);
  heroes.forEach((h) => { delete h.firstElementChild.dataset.emote; h.firstElementChild.dataset.prop = b.dataset.hold; });
  $$('[data-play]').forEach((p) => { p.disabled = !allowed(heroes[0].firstElementChild, p.dataset.play); });
};
for (const b of $$('[data-hero-pose]')) b.onclick = () => { press($$('[data-hero-pose]'), b); heroes.forEach((h) => { const rig = h.firstElementChild; delete rig.dataset.emote; rig.dataset.pose = ''; rig.getBoundingClientRect(); rig.dataset.pose = b.dataset.heroPose; }); };

// Same markup as quiz-progress.tsx. Updated in place so the bar glides.
const TOTAL = 12;
let answered = 0, run = 0;
const bar = document.querySelector('#progress');
bar.innerHTML = '<div class="wrap"><div class="track" role="progressbar" aria-label="Questions answered" aria-valuemin="0" aria-valuemax="' + TOTAL + '"><div class="fill"><div class="gold"></div></div></div><div role="status"></div></div>';
function show() {
  const hot = run >= 3, percent = answered / TOTAL * 100 + '%', track = bar.querySelector('.track');
  bar.firstElementChild.className = 'wrap' + (hot ? ' hot' : '') + (hot && run % 5 === 0 ? ' big' : '');
  track.setAttribute('aria-valuenow', answered);
  bar.querySelector('.fill').style.width = percent;
  let star = bar.querySelector('.star');
  if (!hot) star?.remove();
  else {
    if (!star) { star = document.createElement('span'); star.className = 'star'; star.setAttribute('aria-hidden', 'true'); track.append(star); }
    star.style.left = percent;
    star.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3l2.700 5.800 6.300.800-4.600 4.400 1.200 6.300L12 17.200l-5.600 3.100 1.200-6.300L3 9.600l6.300-.800z" fill="#FFC800" stroke="#FFC800" stroke-width="2.500" stroke-linejoin="round"/></svg>' + [[-14, -22], [10, -26], [22, -6], [16, 20], [-10, 22]].map(([x, y]) => '<i class="spark" style="--x:' + x + 'px;--y:' + y + 'px"></i>').join('');
  }
  bar.querySelector('[role=status]').innerHTML = hot ? '<span class="label">' + run + ' in a row</span>' : '';
}
for (const b of $$('[data-answer]')) b.onclick = () => { if (answered === TOTAL) return; answered++; run = b.dataset.answer === '1' ? run + 1 : 0; show(); };
document.querySelector('#restart').onclick = () => { answered = run = 0; show(); };
show();
$$('[data-play]').forEach((p) => { p.disabled = !allowed(heroes[0].firstElementChild, p.dataset.play); });
</script>
</html>
`);

// Logo: Whiz peeking over the bottom edge. The icon is a full square, because phones round the corners themselves.
// The peek files have no background: rest the flat bottom edge on top of a card.
// The tab files crop in on the face, because the eyes vanish at 16px otherwise.
export const icon = (look, color = '#CDB8EC', box = '530 135 980 980') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" fill="none"><path d="M0 0h2048v2048H0z" fill="${color}"/>${build(false, false, look)}</svg>\n`;
export const tab = (look) => icon(look, '#CDB8EC', '720 425 690 690');
export const peek = (look) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="430 160 1170 955" fill="none">${build(false, false, look)}</svg>\n`;
for (const look of ['cheeky', 'happy', 'wink']) {
  writeFileSync(new URL(`../logo/icon-${look}.svg`, import.meta.url), icon(look));
  writeFileSync(new URL(`../logo/tab-${look}.svg`, import.meta.url), tab(look));
  writeFileSync(new URL(`../logo/peek-${look}.svg`, import.meta.url), peek(look));
}
