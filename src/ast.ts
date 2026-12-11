export type BinaryOp = "=" | "<>" | "<" | ">" | "<=" | ">=" | "&" | "+" | "-" | "*" | "/" | "^";

export type Expr =
	| { kind: "number"; value: number }
	| { kind: "string"; value: string }
	| { kind: "boolean"; value: boolean }
	| { kind: "columnId"; id: string }
	| { kind: "columnName"; name: string }
	| { kind: "unary"; op: "+" | "-"; operand: Expr }
	| { kind: "binary"; op: BinaryOp; left: Expr; right: Expr }
	| { kind: "call"; name: string; args: Expr[] };
