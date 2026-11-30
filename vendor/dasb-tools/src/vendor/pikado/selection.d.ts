export class Selection {
  constructor(width:number,height:number);
  width:number;height:number;mask:Uint8ClampedArray|null;version:number;
  active:boolean;
  clone():Selection;clear():void;selectAll():void;set(mask:Uint8ClampedArray):void;resize(w:number,h:number):void;
  at(x:number,y:number):number;combine(other:Uint8ClampedArray,mode?:string):void;invert():void;
  static rectMask(x:number,y:number,w:number,h:number,width:number,height:number):Uint8ClampedArray;
  static ellipseMask(cx:number,cy:number,rx:number,ry:number,width:number,height:number):Uint8ClampedArray;
  static rasterizePath(path:Path2D,width:number,height:number,options?:object):Uint8ClampedArray;
  fromPath(path:Path2D,mode?:string,options?:object):void;
  feather(radius:number):void;expand(amount:number):void;contract(amount:number):void;border(width:number):void;smooth(radius:number):void;
  translate(dx:number,dy:number):void;bounds():{x:number;y:number;width:number;height:number}|null;
  toCanvas():HTMLCanvasElement;toAlphaCanvas():HTMLCanvasElement;contour():Path2D|null;
  static fromCanvas(canvas:HTMLCanvasElement):Selection;
}
