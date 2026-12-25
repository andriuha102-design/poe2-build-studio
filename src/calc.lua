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

-- Подбор: быстрые замены без перезагрузки билда. Дольше LIMIT секунд не считаем, отдаём что успели.
local LIMIT = 40
local function array(list) return setmetatable(list, { __jsontype = "array" }) end
local function result(o) return math.max(number(o.CombinedDPS) or 0, o.Minion and number(o.Minion.CombinedDPS) or 0), number(o.TotalEHP) or 0 end

--- Соседние крупные узлы дерева и взятые узлы, от которых мало толку.
function ops.nodes(group)
	if group > 0 and group ~= build.mainSocketGroup then choose(group) end
	local calc, base = build.calcsTab:GetMiscCalculator()
	local dps, ehp = result(base)
	local list, weak, start, partial, queue = {}, {}, os.clock(), false, {}
	for id, node in pairs(build.spec.nodes) do
		if not node.ascendancyName and node.modKey ~= "" and (node.type == "Notable" or node.type == "Keystone") then
			if node.alloc then
				if node.depends and #node.depends <= 6 then queue[#queue + 1] = { node = node, cost = 0 } end
			elseif node.path and #node.path > 0 and #node.path <= 6 then queue[#queue + 1] = { node = node, cost = #node.path } end
		end
	end
	table.sort(queue, function(a, b) return a.cost == b.cost and a.node.id < b.node.id or a.cost < b.cost end)
	for _, item in ipairs(queue) do
		if os.clock() - start > LIMIT then partial = true break end
		local node, set, ids = item.node, {}, {}
		for _, n in ipairs(item.cost == 0 and node.depends or node.path) do set[n] = true ids[#ids + 1] = n.id end
		if item.cost == 0 then
			set[node] = true
			local d, e = result(calc({ removeNodes = set }, false))
			weak[#weak + 1] = { id = node.id, count = #ids, dps = d, ehp = e }
		else
			local d, e = result(calc({ addNodes = set }, false))
			list[#list + 1] = { id = node.id, path = array(ids), dps = d, ehp = e }
		end
	end
	return { base = { dps = dps, ehp = ehp }, list = array(list), weak = array(weak), partial = partial }
end

--- Камни поддержки главного умения: пробуем каждый подходящий на свободном месте или вместо самого слабого.
function ops.supports(group)
	if group > 0 and group ~= build.mainSocketGroup then choose(group) end
	local socket = build.skillsTab.socketGroupList[build.mainSocketGroup]
	local main = build.calcsTab.mainEnv.player.mainSkill
	local calc, first = build.calcsTab:GetMiscCalculator()
	local base = result(first)
	local gems, own, place, worst, old, count, start, partial, list = socket.gemList, {}, #socket.gemList + 1, -1, nil, 0, os.clock(), false, {}
	local family = function(name) return (name:gsub(" [IVX]+$", "")) end
	-- Умение от вещи своих гнёзд не имеет.
	if socket.source or not main then return { base = base, list = array(list), given = true, partial = false } end
	for i, gem in ipairs(gems) do
		local data = gem.gemData
		if data and data.grantedEffect.support then
			count = count + 1
			local on = gem.enabled
			gem.enabled = false
			local without = result(calc(nil, false, nil, true))
			gem.enabled = on
			if worst < 0 or without > worst then worst, place, old = without, i, data.name end
			own[family(data.name)] = i
		end
	end
	local full = count >= 5
	if not full then place, old = #gems + 1, nil end
	local was = gems[place]
	for id, data in pairs(build.data.gems) do
		local effect = data.grantedEffect
		if effect.support and not effect.legacy and not effect.fromItem and not effect.fromTree and (not own[family(data.name)] or own[family(data.name)] == place)
			and data.name ~= old and calcLib.canGrantedEffectSupportActiveSkill(effect, main) then
			if os.clock() - start > LIMIT then partial = true break end
			gems[place] = { level = data.naturalMaxLevel or 1, quality = 0, count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true, gemId = data.id, nameSpec = data.name, skillId = data.grantedEffectId, gemData = data }
			local good, output = pcall(calc, nil, false, nil, true)
			if good then list[#list + 1] = { id = data.gameId, name = data.name, dps = (result(output)) } end
		end
	end
	gems[place] = was
	return { base = base, list = array(list), old = old, full = full, partial = partial }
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
