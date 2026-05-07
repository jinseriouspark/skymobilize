'use client';

import { useEffect, useRef } from 'react';
import type { MatchedOperator } from '@/lib/api';

interface GlobeProps {
  matchings?: MatchedOperator[];
  scenario?: {
    latitude: number;
    longitude: number;
    region: string;
    type: string;
    severity?: string;
    golden_time_minutes: number;
  };
  operatorPositions?: Array<{ lat: number; lon: number }>;
}

const RADIUS = 100;

function latLonToVec3Raw(lat: number, lon: number, r: number) {
  const phi = (90 - lat) * Math.PI / 180;
  const theta = (lon + 180) * Math.PI / 180;
  return [
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  ];
}

export default function Globe3D({ matchings, scenario, operatorPositions }: GlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Scene 핸들 — 한 번만 빌드, 시나리오/매칭 변경 시 ref 통해 업데이트
  const handleRef = useRef<any>(null);

  // === MOUNT: scene 1회 빌드 ===
  useEffect(() => {
    if (!containerRef.current) return;
    if (typeof window === 'undefined') return;
    let cancelled = false;
    let cleanupFn: (() => void) | null = null;

    import('three').then((THREE) => {
      if (cancelled || !containerRef.current) return;
      const container = containerRef.current;
      const W = container.clientWidth;
      const H = container.clientHeight;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x040608);

      const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 2000);
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(W, H);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      container.appendChild(renderer.domElement);

      const latLonToVec3 = (lat: number, lon: number, r: number) => {
        const [x, y, z] = latLonToVec3Raw(lat, lon, r);
        return new THREE.Vector3(x, y, z);
      };

      // === 별 ===
      const stars = new THREE.BufferGeometry();
      const starPos: number[] = [];
      for (let i = 0; i < 2400; i++) {
        const r = 800 + Math.random() * 200;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        starPos.push(
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.cos(phi),
          r * Math.sin(phi) * Math.sin(theta)
        );
      }
      stars.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
      scene.add(new THREE.Points(stars, new THREE.PointsMaterial({
        size: 1.2, color: 0xffffff, sizeAttenuation: false,
        transparent: true, opacity: 0.65,
      })));

      // === 지구 ===
      const earth = new THREE.Mesh(
        new THREE.SphereGeometry(RADIUS, 96, 64),
        new THREE.MeshPhongMaterial({
          color: 0x162a52, emissive: 0x030820, emissiveIntensity: 0.45,
          specular: 0x223355, shininess: 18,
        })
      );
      scene.add(earth);

      // === 대기권 ===
      const atmosphere = new THREE.Mesh(
        new THREE.SphereGeometry(RADIUS * 1.04, 64, 32),
        new THREE.ShaderMaterial({
          transparent: true,
          side: THREE.BackSide,
          uniforms: { glowColor: { value: new THREE.Color(0x4a9eff) } },
          vertexShader: `varying vec3 vNormal; void main() { vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `varying vec3 vNormal; uniform vec3 glowColor; void main() { float intensity = pow(0.65 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.0); gl_FragColor = vec4(glowColor, 1.0) * intensity * 1.4; }`,
        })
      );
      scene.add(atmosphere);

      // === 라이팅 (시나리오 색에 따라 dynamic) ===
      const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
      scene.add(dirLight);
      const ambient = new THREE.AmbientLight(0x404060, 0.55);
      scene.add(ambient);

      // === 한국 해안선 ===
      const koreaCoast = [
        [38.62, 130.08], [38.10, 128.65], [37.55, 129.18], [36.96, 129.40], [36.04, 129.42],
        [35.38, 129.31], [34.98, 128.95], [34.68, 128.18], [34.51, 127.45], [34.33, 126.74],
        [34.55, 126.44], [35.05, 126.27], [35.61, 126.46], [36.30, 126.51], [36.97, 126.50],
        [37.45, 126.40], [37.78, 126.66], [37.97, 124.69], [38.65, 125.45], [38.62, 130.08],
      ];
      scene.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(
          koreaCoast.map(([lat, lon]) => latLonToVec3(lat, lon, RADIUS * 1.002))
        ),
        new THREE.LineBasicMaterial({ color: 0x4aa3ff, transparent: true, opacity: 0.75 })
      ));

      // === 대륙 윤곽 ===
      const continents: Array<Array<[number, number]>> = [
        [[55, 30], [60, 60], [65, 90], [70, 120], [70, 150], [60, 170], [50, 160], [45, 140], [50, 110], [50, 80], [50, 50], [55, 30]],
        [[42, 80], [45, 100], [42, 120], [35, 122], [30, 120], [25, 110], [22, 105], [25, 90], [30, 85], [38, 78], [42, 80]],
        [[35, 75], [33, 78], [28, 85], [22, 88], [15, 80], [8, 78], [10, 73], [20, 70], [25, 68], [30, 72], [35, 75]],
        [[20, 95], [22, 105], [10, 108], [3, 102], [-3, 110], [-8, 115], [-9, 125], [-5, 130], [5, 125], [10, 115], [20, 95]],
        [[45, 142], [42, 144], [38, 142], [35, 140], [33, 132], [34, 130], [37, 137], [41, 140], [45, 142]],
      ];
      continents.forEach(pts => {
        scene.add(new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(
            pts.map(([lat, lon]) => latLonToVec3(lat, lon, RADIUS * 1.001))
          ),
          new THREE.LineBasicMaterial({ color: 0x2a5a8c, transparent: true, opacity: 0.5 })
        ));
      });

      // === 사업자 점 (스파클 셰이더) ===
      const REGIONS_DEFAULT = [
        { count: 2597, latRange: [37.10, 37.85], lonRange: [126.55, 127.45] },
        { count: 1623, latRange: [36.00, 38.50], lonRange: [127.00, 129.20] },
        { count: 1299, latRange: [35.00, 36.50], lonRange: [128.00, 129.50] },
        { count: 974,  latRange: [33.30, 35.50], lonRange: [126.40, 127.80] },
      ];
      function seededRand(seed: number) {
        let s = seed | 0;
        return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 1000000) / 1000000; };
      }
      const opPositions: number[] = [];
      const opPhases: number[] = [];
      if (operatorPositions && operatorPositions.length > 0) {
        operatorPositions.forEach(op => {
          const v = latLonToVec3(op.lat, op.lon, RADIUS * 1.005);
          opPositions.push(v.x, v.y, v.z);
          opPhases.push(Math.random());
        });
      } else {
        const rand = seededRand(42);
        REGIONS_DEFAULT.forEach(region => {
          for (let i = 0; i < region.count; i++) {
            const lat = region.latRange[0] + rand() * (region.latRange[1] - region.latRange[0]);
            const lon = region.lonRange[0] + rand() * (region.lonRange[1] - region.lonRange[0]);
            const v = latLonToVec3(lat, lon, RADIUS * 1.005);
            opPositions.push(v.x, v.y, v.z);
            opPhases.push(rand());
          }
        });
      }
      const opsGeo = new THREE.BufferGeometry();
      opsGeo.setAttribute('position', new THREE.Float32BufferAttribute(opPositions, 3));
      opsGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(opPhases, 1));
      const opsMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(0xffd84a) },
          uSize: { value: 1.4 },
        },
        vertexShader: `
          attribute float aPhase;
          varying float vGlow;
          uniform float uTime;
          uniform float uSize;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            float t = mod(uTime * 0.6 + aPhase * 6.283, 6.283);
            vGlow = 0.5 + 0.5 * sin(t);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = uSize * (0.7 + vGlow * 0.6);
          }
        `,
        fragmentShader: `
          varying float vGlow;
          uniform vec3 uColor;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float d = length(c);
            if (d > 0.5) discard;
            float a = (1.0 - d * 2.0) * (0.55 + vGlow * 0.4);
            gl_FragColor = vec4(uColor, a);
          }
        `,
      });
      const opsPoints = new THREE.Points(opsGeo, opsMat);
      scene.add(opsPoints);

      // === 동적 그룹 (시나리오/매칭) ===
      const dynamicGroup = new THREE.Group();
      scene.add(dynamicGroup);

      // === 카메라 상태 (smooth tween) ===
      const camState = {
        yaw: -127.8 * Math.PI / 180,
        pitch: 36.5 * Math.PI / 180,
        zoom: 280,
      };
      const camTarget = { ...camState };
      let userInteracting = false;

      function updateCamera() {
        camera.position.set(
          camState.zoom * Math.cos(camState.pitch) * Math.cos(camState.yaw),
          camState.zoom * Math.sin(camState.pitch),
          camState.zoom * Math.cos(camState.pitch) * Math.sin(camState.yaw)
        );
        camera.lookAt(0, 0, 0);
      }
      updateCamera();

      // === 인터랙션 ===
      let isDrag = false, lastX = 0, lastY = 0;
      const onMouseDown = (e: MouseEvent) => { isDrag = true; userInteracting = true; lastX = e.clientX; lastY = e.clientY; };
      const onMouseUp = () => { isDrag = false; };
      const onMouseMove = (e: MouseEvent) => {
        if (!isDrag) return;
        camState.yaw -= (e.clientX - lastX) * 0.005;
        camState.pitch += (e.clientY - lastY) * 0.003;
        camState.pitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, camState.pitch));
        camTarget.yaw = camState.yaw;
        camTarget.pitch = camState.pitch;
        lastX = e.clientX; lastY = e.clientY;
        updateCamera();
      };
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        userInteracting = true;
        const factor = e.ctrlKey ? 4.0 : 0.8;
        camState.zoom = Math.max(140, Math.min(900, camState.zoom + e.deltaY * factor));
        camTarget.zoom = camState.zoom;
        updateCamera();
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === '+' || e.key === '=') {
          camTarget.zoom = Math.max(140, camTarget.zoom - 25);
        } else if (e.key === '-' || e.key === '_') {
          camTarget.zoom = Math.min(900, camTarget.zoom + 25);
        }
      };
      renderer.domElement.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('mousemove', onMouseMove);
      renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
      window.addEventListener('keydown', onKey);

      // === Animation loop ===
      const pulses: any[] = [];
      const arcs: any[] = [];
      let frame = 0;
      let animId = 0;

      function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

      function animate() {
        animId = requestAnimationFrame(animate);
        frame++;

        // 카메라 smooth tween (사용자 인터랙션 없을 때만 자동)
        if (!isDrag) {
          const dY = camTarget.yaw - camState.yaw;
          const dP = camTarget.pitch - camState.pitch;
          const dZ = camTarget.zoom - camState.zoom;
          if (Math.abs(dY) > 0.0005 || Math.abs(dP) > 0.0005 || Math.abs(dZ) > 0.5) {
            camState.yaw = lerp(camState.yaw, camTarget.yaw, 0.07);
            camState.pitch = lerp(camState.pitch, camTarget.pitch, 0.07);
            camState.zoom = lerp(camState.zoom, camTarget.zoom, 0.08);
            updateCamera();
          }
        }

        // 사업자 점 셰이더 시간
        opsMat.uniforms.uTime.value = frame * 0.016;

        // 펄스 (작고 잔잔하게)
        pulses.forEach(p => {
          const t = (frame * 0.011 + p.phase) % 1;
          const sc = 1 + t * 1.4;
          p.ring.scale.set(sc, sc, sc);
          p.ring.material.opacity = (1 - t) * (p.maxOpacity || 0.6);
        });

        // 호 + traveler
        arcs.forEach(arc => {
          // progressive draw — 시간차 후 점진적으로 채움
          const elapsed = (frame - arc.startFrame) * 0.02;
          const draw = Math.max(0, Math.min(1, elapsed));
          const drawCount = Math.floor(arc.points.length * draw);
          arc.line.geometry.setDrawRange(0, drawCount);

          // traveler trail (5개)
          if (draw >= 1) {
            arc.phase = (arc.phase + 0.0065) % 1;
            arc.travelers.forEach((tr: any, i: number) => {
              const phaseOffset = i * 0.045;
              const ph = (arc.phase - phaseOffset + 1) % 1;
              const idx = Math.floor(ph * (arc.points.length - 1));
              tr.position.copy(arc.points[idx]);
              tr.material.opacity = (1 - i * 0.18);
              const sc = 1 - i * 0.15;
              tr.scale.set(sc, sc, sc);
            });
          }
        });

        renderer.render(scene, camera);
      }
      animate();

      // === Resize ===
      const onResize = () => {
        const newW = container.clientWidth;
        const newH = container.clientHeight;
        camera.aspect = newW / newH;
        camera.updateProjectionMatrix();
        renderer.setSize(newW, newH);
      };
      window.addEventListener('resize', onResize);

      cleanupFn = () => {
        cancelAnimationFrame(animId);
        renderer.domElement.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('keydown', onKey);
        renderer.domElement.removeEventListener('wheel', onWheel);
        window.removeEventListener('resize', onResize);
        renderer.dispose();
        if (container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
      };

      // === Handle export — 외부에서 dynamicGroup/카메라 갱신 ===
      handleRef.current = {
        THREE,
        scene,
        camera,
        dirLight,
        ambient,
        dynamicGroup,
        pulses,
        arcs,
        camTarget,
        camState,
        latLonToVec3,
        getFrame: () => frame,
        clearDynamic: () => {
          while (dynamicGroup.children.length) {
            const c = dynamicGroup.children[0];
            dynamicGroup.remove(c);
            (c as any).geometry?.dispose?.();
            (c as any).material?.dispose?.();
          }
          pulses.length = 0;
          arcs.length = 0;
        },
      };
    });

    return () => {
      cancelled = true;
      if (cleanupFn) cleanupFn();
      handleRef.current = null;
    };
  }, []);

  // === UPDATE: 시나리오/매칭 변경 시 dynamicGroup 재구성 + 카메라 tween ===
  useEffect(() => {
    const h = handleRef.current;
    if (!h) {
      // mount 끝나기 전이면 retry
      const timer = setInterval(() => {
        if (handleRef.current) {
          clearInterval(timer);
          rebuild();
        }
      }, 50);
      return () => clearInterval(timer);
    }
    rebuild();

    function rebuild() {
      const h = handleRef.current;
      if (!h) return;
      const { THREE, dynamicGroup, pulses, arcs, dirLight, ambient, camTarget, latLonToVec3, getFrame } = h;
      h.clearDynamic();

      // 라이팅 reset
      dirLight.color.setHex(0xffffff);
      dirLight.intensity = 1.2;
      ambient.color.setHex(0x404060);

      if (!scenario) {
        // 시나리오 없으면 한국 중심
        camTarget.yaw = -127.8 * Math.PI / 180;
        camTarget.pitch = 36.5 * Math.PI / 180;
        camTarget.zoom = 280;
        return;
      }

      // 카메라 target = 시나리오 위치 (충분히 멀어서 한국 다 보임)
      camTarget.yaw = -scenario.longitude * Math.PI / 180;
      camTarget.pitch = scenario.latitude * Math.PI / 180;
      camTarget.zoom = 340;

      // critical일 때 라이팅 빨갛게
      if (scenario.severity === 'critical' || scenario.severity === 'high') {
        dirLight.color.setHex(0xffaa90);
        ambient.color.setHex(0x6a2030);
      }

      const dPos = latLonToVec3(scenario.latitude, scenario.longitude, RADIUS * 1.025);

      // 비콘 (메인) — 작게
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(2.0, 20, 16),
        new THREE.MeshBasicMaterial({
          color: 0xff3b4a, depthTest: false, transparent: true, opacity: 1.0,
        })
      );
      beacon.position.copy(dPos);
      beacon.renderOrder = 999;
      dynamicGroup.add(beacon);

      // 비콘 글로우 (작게)
      const beaconGlow = new THREE.Mesh(
        new THREE.SphereGeometry(3.2, 20, 16),
        new THREE.MeshBasicMaterial({
          color: 0xff5566, depthTest: false, transparent: true, opacity: 0.28,
        })
      );
      beaconGlow.position.copy(dPos);
      beaconGlow.renderOrder = 998;
      dynamicGroup.add(beaconGlow);

      // 비콘 펄스 링 2개 (3개에서 줄임, 작게)
      for (let i = 0; i < 2; i++) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(2.6, 2.9, 48),
          new THREE.MeshBasicMaterial({
            color: 0xff5566, side: THREE.DoubleSide, depthTest: false,
            transparent: true, opacity: 0.55,
          })
        );
        ring.position.copy(dPos);
        ring.lookAt(0, 0, 0);
        ring.renderOrder = 997;
        dynamicGroup.add(ring);
        pulses.push({ ring, phase: i * 0.5, maxOpacity: 0.55 });
      }

      // 골든타임 원형 영역 (지구 표면에 그려진 원)
      const gtRadius = (scenario.golden_time_minutes || 30) * 0.06; // km → 표면 호 비례
      const gtSegments = 64;
      const gtPts: any[] = [];
      const baseLat = scenario.latitude;
      const baseLon = scenario.longitude;
      for (let i = 0; i <= gtSegments; i++) {
        const ang = (i / gtSegments) * Math.PI * 2;
        const dLat = Math.cos(ang) * gtRadius;
        const dLon = Math.sin(ang) * gtRadius / Math.cos(baseLat * Math.PI / 180);
        gtPts.push(latLonToVec3(baseLat + dLat, baseLon + dLon, RADIUS * 1.008));
      }
      const gtLine = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(gtPts),
        new THREE.LineDashedMaterial({
          color: 0xff5566, dashSize: 1.5, gapSize: 1.0,
          transparent: true, opacity: 0.55, depthTest: false,
        })
      );
      gtLine.computeLineDistances();
      gtLine.renderOrder = 990;
      dynamicGroup.add(gtLine);

      // === 매칭 시각화 ===
      if (matchings && matchings.length > 0) {
        const startFrame = getFrame();
        const angleStep = (Math.PI * 2) / matchings.length;
        matchings.forEach((m, i) => {
          const angle = i * angleStep;
          // 매칭 사업자 위치 — 시나리오 주위에 더 넓게 흩어지게
          const arrival = m.predicted_arrival_minutes || 15;
          const radiusDeg = 0.4 + arrival * 0.04; // 0.4°~1.5° (≈40~150km)
          const offsetLat = scenario.latitude + Math.cos(angle) * radiusDeg;
          const offsetLon = scenario.longitude + Math.sin(angle) * radiusDeg / Math.cos(scenario.latitude * Math.PI / 180);
          const opPos = latLonToVec3(offsetLat, offsetLon, RADIUS * 1.005);

          // 매칭 dot (작게)
          const dotColor = m.meets_golden_time ? 0x10ffa1 : 0xffd84a;
          const dot = new THREE.Mesh(
            new THREE.SphereGeometry(1.4, 16, 12),
            new THREE.MeshBasicMaterial({
              color: dotColor, depthTest: false, transparent: true, opacity: 1.0,
            })
          );
          dot.position.copy(opPos);
          dot.renderOrder = 996;
          dynamicGroup.add(dot);

          // halo (작게, 잔잔하게)
          const halo = new THREE.Mesh(
            new THREE.RingGeometry(1.8, 2.1, 32),
            new THREE.MeshBasicMaterial({
              color: dotColor, side: THREE.DoubleSide, depthTest: false,
              transparent: true, opacity: 0.5,
            })
          );
          halo.position.copy(opPos);
          halo.lookAt(0, 0, 0);
          halo.renderOrder = 995;
          dynamicGroup.add(halo);
          pulses.push({ ring: halo, phase: i * 0.3, maxOpacity: 0.5 });

          // 호 (progressive draw)
          const arcPts: any[] = [];
          const start = opPos.clone();
          const end = dPos.clone();
          const mid = start.clone().add(end).multiplyScalar(0.5);
          const midDist = mid.length();
          mid.normalize().multiplyScalar(midDist + 22);
          for (let t = 0; t <= 1.001; t += 1 / 80) {
            const p1 = start.clone().lerp(mid, t);
            const p2 = mid.clone().lerp(end, t);
            arcPts.push(p1.lerp(p2, t));
          }
          const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
          arcGeo.setDrawRange(0, 0); // 시작은 0개
          const arcLine = new THREE.Line(
            arcGeo,
            new THREE.LineBasicMaterial({
              color: dotColor, transparent: true, opacity: 0.85, depthTest: false,
            })
          );
          arcLine.renderOrder = 994;
          dynamicGroup.add(arcLine);

          // traveler 트레일 (5개, 점점 작고 투명)
          const travelers: any[] = [];
          for (let k = 0; k < 5; k++) {
            const tr = new THREE.Mesh(
              new THREE.SphereGeometry(0.5 - k * 0.06, 8, 6),
              new THREE.MeshBasicMaterial({
                color: 0xffffff, depthTest: false,
                transparent: true, opacity: 1 - k * 0.18,
              })
            );
            tr.renderOrder = 993;
            dynamicGroup.add(tr);
            travelers.push(tr);
          }

          arcs.push({
            points: arcPts,
            line: arcLine,
            travelers,
            phase: 0,
            startFrame: startFrame + i * 22, // 매칭 호 시간차 (한 줄씩 자라기)
          });
        });
      }
    }
  }, [scenario, matchings]);

  return <div ref={containerRef} className="w-full h-full" style={{ background: '#040608' }} />;
}
