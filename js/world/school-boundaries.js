// Projected from project_tutaev_game/map.osm (© OpenStreetMap contributors).
// School 6: barrier=fence. School 4: amenity=school, use the lot boundary.
// The gaps below are inferred from intersections with mapped paths.
export const schools = {
  6: {
    way: 154991153,
    outline: [[-973.5,87.3],[-923.7,158.4],[-906.4,172.7],[-880.2,190.9],[-850.8,208.8],[-822.8,172.4],[-807.2,183.6],[-799.6,174.2],[-784.8,185.2],[-736.2,118.8],[-833.7,49.2],[-831.2,45.5],[-842.3,8.7],[-868.4,-13.7],[-891.8,-12.5]],
    gates: {1:[-912.75,167.45,3.8], 8:[-767.75,161.90,5], 9:[-823.54,56.45,4]},
  },
  4: {
    way: 249335031,
    outline: [[-431.2,-451],[-408.7,-482.4],[-339.9,-433.9],[-343.2,-429.2],[-354.3,-413.7],[-338.7,-402.8],[-337,-401.6],[-372.9,-351.3],[-501.2,-441.7],[-473.4,-480.7]],
    // The neighbouring building at 61 Shitova forms part of the boundary.
    walls: [3,4],
    gates: {1:[-371.65,-456.28,5]},
  },
};

export function fenceRuns({outline,gates,walls=[]}) {
  const runs=[];
  outline.forEach((start,i)=>{
    if(walls.includes(i)) return;
    const end=outline[(i+1)%outline.length];
    if(!gates[i]) {
      runs.push([start,end]);
      return;
    }
    const [x,z,width]=gates[i];
    const dx=end[0]-start[0], dz=end[1]-start[1];
    const scale=width/(2*Math.hypot(dx,dz));
    runs.push([start,[x-dx*scale,z-dz*scale]],[[x+dx*scale,z+dz*scale],end]);
  });
  return runs;
}
