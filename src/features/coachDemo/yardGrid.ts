// An installed split can be off the half-yard grid. Step to the first mark
// in the chosen direction without rounding the other coordinate.
export const nextGridMark = (value:number, direction:number) =>
  (direction<0 ? Math.ceil(value*2)-1 : Math.floor(value*2)+1)/2;
