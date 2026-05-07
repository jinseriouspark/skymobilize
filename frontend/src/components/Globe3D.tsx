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
    golden_time_minutes: number;
  };
  operatorPositions?: Array<{ lat: number; lon: number }>;
}

export default function Globe3D({ matchings, scenario, operatorPositions }: GlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<any>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (typeof window === 'undefined') return;

    let cleanup: (() => void) | null = null;

    // Three.js 동적 로드 (SSR 회피)
    import('three').then((THREE) => {
      const container = containerRef.current!;
      const W = container.clientWidth;
      const H = container.clientHeight;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x000008);

      const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 2000);
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(W, H);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      container.appendChild(renderer.domElement);

      const RADIUS = 100;

      // 별
      const stars = new THREE.BufferGeometry();
      const starPos: number[] = [];
      for (let i = 0; i < 2000; i++) {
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
        transparent: true, opacity: 0.7,
      })));

      // 지구
      const earth = new THREE.Mesh(
        new THREE.SphereGeometry(RADIUS, 96, 64),
        new THREE.MeshPhongMaterial({
          color: 0x1a3a6e, emissive: 0x041025, emissiveIntensity: 0.4,
          specular: 0x223355, shininess: 18,
        })
      );
      scene.add(earth);

      // 대기권
      const atmosphere = new THREE.Mesh(
        new THREE.SphereGeometry(RADIUS * 1.04, 64, 32),
        new THREE.ShaderMaterial({
          transparent: true,
          side: THREE.BackSide,
          uniforms: { glowColor: { value: new THREE.Color(0x4a90e2) } },
          vertexShader: `varying vec3 vNormal; void main() { vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `varying vec3 vNormal; uniform vec3 glowColor; void main() { float intensity = pow(0.65 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.0); gl_FragColor = vec4(glowColor, 1.0) * intensity * 1.4; }`,
        })
      );
      scene.add(atmosphere);

      scene.add(new THREE.DirectionalLight(0xffffff, 1.2));
      scene.add(new THREE.AmbientLight(0x404060, 0.5));

      function latLonToVec3(lat: number, lon: number, r: number) {
        const phi = (90 - lat) * Math.PI / 180;
        const theta = (lon + 180) * Math.PI / 180;
        return new THREE.Vector3(
          -r * Math.sin(phi) * Math.cos(theta),
          r * Math.cos(phi),
          r * Math.sin(phi) * Math.sin(theta)
        );
      }

      // 한국 해안선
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
        new THREE.LineBasicMaterial({ color: 0x4488cc, transparent: true, opacity: 0.7 })
      ));

      // 대륙 윤곽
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
          new THREE.LineBasicMaterial({ color: 0x2a5588, transparent: true, opacity: 0.55 })
        ));
      });

      // 사업자 점 (props 또는 합성 6,493명)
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
      if (operatorPositions && operatorPositions.length > 0) {
        operatorPositions.forEach(op => {
          const v = latLonToVec3(op.lat, op.lon, RADIUS * 1.005);
          opPositions.push(v.x, v.y, v.z);
        });
      } else {
        const rand = seededRand(42);
        REGIONS_DEFAULT.forEach(region => {
          for (let i = 0; i < region.count; i++) {
            const lat = region.latRange[0] + rand() * (region.latRange[1] - region.latRange[0]);
            const lon = region.lonRange[0] + rand() * (region.lonRange[1] - region.lonRange[0]);
            const v = latLonToVec3(lat, lon, RADIUS * 1.005);
            opPositions.push(v.x, v.y, v.z);
          }
        });
      }
      const opsGeo = new THREE.BufferGeometry();
      opsGeo.setAttribute('position', new THREE.Float32BufferAttribute(opPositions, 3));
      scene.add(new THREE.Points(opsGeo, new THREE.PointsMaterial({
        size: 1.4, color: 0xffd966, sizeAttenuation: false,
        transparent: true, opacity: 0.85,
      })));

      // 시나리오 + 매칭 시각화
      const dynamicGroup = new THREE.Group();
      scene.add(dynamicGroup);
      const pulses: any[] = [];
      const arcs: any[] = [];

      if (scenario) {
        const dPos = latLonToVec3(scenario.latitude, scenario.longitude, RADIUS * 1.005);
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(1.6, 16, 12),
          new THREE.MeshBasicMaterial({ color: 0xff3344 })
        );
        beacon.position.copy(dPos);
        dynamicGroup.add(beacon);

        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(2.5, 2.8, 32),
            new THREE.MeshBasicMaterial({
              color: 0xff5566, side: THREE.DoubleSide,
              transparent: true, opacity: 0.7,
            })
          );
          ring.position.copy(dPos);
          ring.lookAt(0, 0, 0);
          dynamicGroup.add(ring);
          pulses.push({ ring, phase: i * 0.66 });
        }

        if (matchings && matchings.length > 0) {
          // 매칭 결과는 operator_id로 좌표를 모르니 원형으로 시각화
          // 실 데이터 통합 시 operator_id → 좌표 lookup
          const angleStep = (Math.PI * 2) / matchings.length;
          matchings.forEach((m, i) => {
            const angle = i * angleStep;
            const radius_offset = 15 + (m.predicted_arrival_minutes || 10) * 0.5;
            const offsetLat = scenario.latitude + Math.cos(angle) * 0.5 * (radius_offset / 30);
            const offsetLon = scenario.longitude + Math.sin(angle) * 0.5 * (radius_offset / 30);
            const opPos = latLonToVec3(offsetLat, offsetLon, RADIUS * 1.005);

            const dot = new THREE.Mesh(
              new THREE.SphereGeometry(1.0, 16, 12),
              new THREE.MeshBasicMaterial({ color: 0x10b981 })
            );
            dot.position.copy(opPos);
            dynamicGroup.add(dot);

            const halo = new THREE.Mesh(
              new THREE.RingGeometry(1.6, 1.9, 24),
              new THREE.MeshBasicMaterial({
                color: 0x10b981, side: THREE.DoubleSide,
                transparent: true, opacity: 0.7,
              })
            );
            halo.position.copy(opPos);
            halo.lookAt(0, 0, 0);
            dynamicGroup.add(halo);
            pulses.push({ ring: halo, phase: i * 0.3 });

            // arc
            const arcPts: any[] = [];
            const start = opPos.clone();
            const end = dPos.clone();
            const mid = start.clone().add(end).multiplyScalar(0.5);
            const midDist = mid.length();
            mid.normalize().multiplyScalar(midDist + 18);
            for (let t = 0; t <= 1; t += 1 / 60) {
              const p1 = start.clone().lerp(mid, t);
              const p2 = mid.clone().lerp(end, t);
              arcPts.push(p1.lerp(p2, t));
            }
            dynamicGroup.add(new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(arcPts),
              new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.5 })
            ));

            const traveler = new THREE.Mesh(
              new THREE.SphereGeometry(0.6, 8, 6),
              new THREE.MeshBasicMaterial({ color: 0xffffff })
            );
            dynamicGroup.add(traveler);
            arcs.push({ points: arcPts, traveler, phase: Math.random() });
          });
        }
      }

      // 카메라 회전 (한국 고정)
      let yaw = -127.8 * Math.PI / 180;
      let pitch = 36.5 * Math.PI / 180;
      let zoom = 280;
      let isDrag = false;
      let lastX = 0, lastY = 0;

      function updateCamera() {
        camera.position.set(
          zoom * Math.cos(pitch) * Math.cos(yaw),
          zoom * Math.sin(pitch),
          zoom * Math.cos(pitch) * Math.sin(yaw)
        );
        camera.lookAt(0, 0, 0);
      }
      updateCamera();

      const onMouseDown = (e: MouseEvent) => { isDrag = true; lastX = e.clientX; lastY = e.clientY; };
      const onMouseUp = () => { isDrag = false; };
      const onMouseMove = (e: MouseEvent) => {
        if (!isDrag) return;
        yaw -= (e.clientX - lastX) * 0.005;
        pitch += (e.clientY - lastY) * 0.003;
        pitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, pitch));
        lastX = e.clientX; lastY = e.clientY;
        updateCamera();
      };
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        zoom = Math.max(180, Math.min(600, zoom + e.deltaY * 0.3));
        updateCamera();
      };

      renderer.domElement.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('mousemove', onMouseMove);
      renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

      let frame = 0;
      let animId = 0;
      function animate() {
        animId = requestAnimationFrame(animate);
        frame++;
        pulses.forEach(p => {
          const t = (frame * 0.012 + p.phase) % 1;
          const sc = 1 + t * 3;
          p.ring.scale.set(sc, sc, sc);
          p.ring.material.opacity = (1 - t) * 0.7;
        });
        arcs.forEach(arc => {
          arc.phase = (arc.phase + 0.006) % 1;
          arc.traveler.position.copy(arc.points[Math.floor(arc.phase * (arc.points.length - 1))]);
        });
        renderer.render(scene, camera);
      }
      animate();

      const onResize = () => {
        const newW = container.clientWidth;
        const newH = container.clientHeight;
        camera.aspect = newW / newH;
        camera.updateProjectionMatrix();
        renderer.setSize(newW, newH);
      };
      window.addEventListener('resize', onResize);

      cleanup = () => {
        cancelAnimationFrame(animId);
        renderer.domElement.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('mousemove', onMouseMove);
        renderer.domElement.removeEventListener('wheel', onWheel);
        window.removeEventListener('resize', onResize);
        renderer.dispose();
        if (container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
      };

      sceneRef.current = { scene, renderer, camera };
    });

    return () => {
      if (cleanup) cleanup();
    };
  }, [matchings, scenario, operatorPositions]);

  return <div ref={containerRef} className="w-full h-full" style={{ background: '#000008' }} />;
}
