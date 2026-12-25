/** Luz que atravessa papel, linho e folha quando a fonte está do outro lado. */
export function transmit(fragmentShader: string, glow: string, color: string): string {
  return fragmentShader.replace(
    '#include <lights_physical_pars_fragment>',
    /* glsl */ `#include <lights_physical_pars_fragment>
    void RE_Direct_Through(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal,
      const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material,
      inout ReflectedLight reflectedLight) {
      RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      float behind = saturate(-dot(geometryNormal, directLight.direction));
      reflectedLight.directDiffuse += behind * ${glow} * directLight.color * ${color} * BRDF_Lambert(material.diffuseColor);
    }
    #undef RE_Direct
    #define RE_Direct RE_Direct_Through`,
  )
}
