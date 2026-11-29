// Mirrors the two shipped camera projections, using the uniformly scaled view.
export function cameraPoint(b,x,y){const portrait=b.height/b.width>1.1;return {x:b.x+(180+(x-180)*(.8+.2*y/280))/360*b.width,y:b.y+((portrait?58:48)+(portrait?1.4:.88)*y)/(portrait?480:325)*b.height};}
export async function clickQuick(page,selector){if(!(await page.locator(selector).isVisible()))await page.locator('#quick-toggle').click();await page.locator(selector).click();}
