'use strict';
const LongShot=(()=>{
  const start={x:104,y:322,camera:0,angle:0},goal=1700,lip=1682;
  function pull(dx,dy){
    const limit=Math.min(1,78/Math.hypot(dx,dy));
    return {...start,x:start.x+dx*limit,y:start.y+Math.min(56,dy*limit)};
  }
  function launch(route,from){
    const dx=from.x-start.x,dy=from.y-start.y;
    const power=Math.hypot(dx,dy)/78;
    const roll=route==='C',bank=route==='B';
    const flight=(roll?9.9:bank?9.1:8.1)-1.4*power+.22*dx/78;
    const end=roll?lip:goal-5,span=end-from.x;
    const landing=.51+.05*dy/78;
    // Constant horizontal launch speed, then rolling friction down to 5 px/s.
    const slow=5*flight,fast=(2*span-slow*(1-landing))/(1+landing);
    function travel(u){
      if(!roll)return span*u*(1+.82*u*u*(1-u));
      const r=Math.max(0,u-landing);
      return fast*u-(fast-slow)*r*r/(2*(1-landing));
    }
    const padX=from.x+travel(.405);
    const lift=182+30*power+14*dy/78;
    // Sections end at the actual centres of contact (ball radius 12).
    const arcs=bank?[[.29,388,148],[.405,256,18],[.54,388,16],[.765,388,94],[1,388,59]]:
      roll?[[landing,388,lift*.74],[1,388,0]]:[[1,388,lift]];
    function height(u){
      let last=0,y=from.y;
      for(const [time,to,h] of arcs){
        if(u<=time){
          const s=(u-last)/(time-last);
          return y+(to-y)*s-4*h*s*(1-s);
        }
        last=time;y=to;
      }
    }
    const duration=flight+(roll?.88:.28),impact=duration,length=duration+.68;
    const edgeSpeed=roll?5:.18*span/flight;
    const spin=roll?1/12:(.033+.018*power+.005*dy/78);
    const turns=span*spin;
    const vy=bank?236/(.235*flight):(388-from.y+4*lift)/flight;
    function pose(t){
      const u=Math.min(t/flight,1),d=travel(u);
      let x=from.x+d,y=height(u),angle=d*spin;
      if(t>flight){
        const s=Math.min(1,(t-flight)/(duration-flight));
        if(roll){
          // Round the left lip before dropping inside the cup.
          const q=Math.min(1,s/.64);
          const a=.64*.88*edgeSpeed/12;
          const theta=q*(a+q*(Math.PI/2-a));
          x=lip+12*Math.sin(theta);
          y=400-12*Math.cos(theta);
          angle=turns+theta;
          if(s>.64){
            const f=(s-.64)/.36;
            const v=12*(Math.PI-a)*.36/.64;
            x+=6*f*f*(3-2*f);
            y+=f*(v+(24-v)*f);
            angle+=.36/.64*(Math.PI-a)*f*(1-f/2);
          }
        }else{
          const v=edgeSpeed*.28;
          x=end+s*(v+(15-2*v)*s+(v-10)*s*s);
          y=388+s*(vy*.28+(36-vy*.28)*s);
          angle=turns+(x-end)*spin;
        }
      }
      // Soft camera dead zone near launch, lead easing out near the flag.
      const z=Math.max(0,x-112);
      const camera=z*z/(z+34)+24*Math.pow(x/goal,8);
      return {x,y,angle,camera,pad:bank?padX:0};
    }
    const contacts=arcs.slice(0,-1).map(a=>a[0]*flight);
    const cues=[{time:0,name:'throw'},...contacts.map(time=>({time,name:'rail'}))];
    return {route,flight,hit:contacts[0]??flight,duration,impact,length,pose,cues,finish:'bull1',
      keyTimes:[...contacts,flight,flight+(duration-flight)*.64]};
  }
  return {start,goal,lip,pull,launch};
})();
