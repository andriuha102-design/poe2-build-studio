-- Расчёт билда файлами Path of Building 2 без его окна. Рабочая папка: pob/src.
-- Программа вызывает studio(op, xml, group) и получает ответ в JSON.
package.path = "../runtime/lua/?.lua;../runtime/lua/?/init.lua;" .. package.path
package.cpath = "../runtime/?.dll"
arg = {}
-- Стандартный вывод занят ответами программе, поэтому журнал Path of Building отключён.
print = function() end
io.write = function() end
io.read = function() return "" end

local ok, problem = pcall(dofile, "HeadlessWrapper.lua")
if not ok or not build then
	error("Path of Building: " .. tostring(problem or (__mainObject__ and __mainObject__.promptMsg) or "нет ответа"), 0)
end
ConPrintf = function() end

local json = require("dkjson")
local STATS = {
	"Life", "EnergyShield", "Mana", "Spirit", "Armour", "Evasion", "Ward", "TotalEHP",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"EffectiveBlockChance", "PhysicalDamageReduction", "EvadeChance", "EffectiveMovementSpeedMod",
	"LifeRegenRecovery", "ManaRegenRecovery", "EnergyShieldRegenRecovery", "LifeUnreserved", "ManaUnreserved", "SpiritUnreserved",
	"CombinedDPS", "TotalDPS", "TotalDotDPS", "AverageDamage", "Speed", "CritChance", "CritMultiplier", "HitChance", "Cooldown", "ManaCost",
	"Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
}

local function number(v)
	-- Бесконечность и «не число» в JSON записать нельзя.
	return type(v) == "number" and v == v and v < math.huge and v > -math.huge and v or nil
end

local function damage()
	local o = build.calcsTab.mainOutput or {}
	local own, minion = number(o.CombinedDPS) or 0, o.Minion and number(o.Minion.CombinedDPS) or 0
	return math.max(own, minion), minion > own
end

local function describe(index)
	local group = build.skillsTab.socketGroupList[index]
	local list = group and group.displaySkillList
	local skill = list and list[group.mainActiveSkill or 1]
	return { i = index, name = skill and skill.activeEffect.grantedEffect.name or nil, on = group and group.enabled and true or false }
end

local function choose(index)
	if build.skillsTab.socketGroupList[index] then
		build.mainSocketGroup = index
		build.buildFlag = true
		runCallback("OnFrame")
	end
end

local ops = {}

--- Показатели билда с выбранным главным умением (0 — как записано в билде).
function ops.calc(group)
	if group > 0 and group ~= build.mainSocketGroup then choose(group) end
	local o, result = build.calcsTab.mainOutput or {}, {}
	for _, key in ipairs(STATS) do result[key] = number(o[key]) end
	local dps, minion = damage()
	result.DPS = dps
	local lines = {}
	for _, line in ipairs(build.controls.warnings and build.controls.warnings.lines or {}) do lines[#lines + 1] = StripEscapes(tostring(line)) end
	return { stats = result, minion = minion, skill = describe(build.mainSocketGroup), warnings = setmetatable(lines, { __jsontype = "array" }) }
end

--- Урон каждой группы умений.
function ops.skills()
	local list, main = {}, build.mainSocketGroup
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		local row = describe(i)
		if row.on and row.name then
			choose(i)
			row.dps, row.minion = damage()
			list[#list + 1] = row
		end
	end
	return { main = main, list = setmetatable(list, { __jsontype = "array" }) }
end

function studio(op, xml, group)
	__mainObject__.promptMsg = nil
	loadBuildFromXML(xml, "studio")
	if __mainObject__.promptMsg then
		error(StripEscapes(tostring(__mainObject__.promptMsg)), 0)
	end
	local result = ops[op](tonumber(group) or 0)
	collectgarbage("step", 2000)
	return json.encode(result)
end
