const { InstanceBase, InstanceStatus, Regex, TCPHelper, runEntrypoint } = require('@companion-module/base')

const models = [
	{ id: '16', label: 'RDL MX4k1616' },
	{ id: '8', label: 'RDL MX4K88' },
]

const edidChoices = [
	{ id: '1', label: '1080p @60 ,Stereo Audio 2.0' },
	{ id: '2', label: '1080p @60 ,Dolby/DTS 5.1' },
	{ id: '3', label: '1080p @60 ,HD Audio 7.1' },
	{ id: '4', label: '1080i,Stereo Audio 2.0' },
	{ id: '5', label: '1080i,Dolby/DTS 5.1' },
	{ id: '6', label: '1080i,HD Audio 7.1' },
	{ id: '7', label: '3D,Stereo Audio 2.0' },
	{ id: '8', label: '3D,Dolby/DTS 5.1' },
	{ id: '9', label: '3D,HD Audio 7.1' },
	{ id: '10', label: '4K @30 4:4:4,Stereo Audio 2.0' },
	{ id: '11', label: '4K @30 4:4:4,Dolby/DTS 5.1' },
	{ id: '12', label: '4K @30 4:4:4,HD Audio 7.1' },
	{ id: '13', label: '4K @60 4:2:0,Stereo Audio 2.0' },
	{ id: '14', label: '4K @60 4:2:0,Dolby/DTS 5.1' },
	{ id: '15', label: '4K @60 4:2:0,HD Audio 7.1' },
	{ id: '16', label: '4K @60 4:4:4,Stereo Audio 2.0' },
	{ id: '17', label: '4K @60 4:4:4,Dolby/DTS 5.1' },
	{ id: '18', label: '4K @60 4:4:4,HD Audio 7.1' },
	{ id: '19', label: '4K @60 4:4:4,Stereo Audio 2.0 HDR' },
	{ id: '20', label: '4K @60 4:4:4,Dolby/DTS 5.1 HDR' },
	{ id: '21', label: '4K @60 4:4:4,HD Audio 7.1 HDR' },
	{ id: '22', label: 'User 1' },
	{ id: '23', label: 'User 2' },
]
const allInputs = { id: '0', label: 'All Inputs' }
const powerChoices = [
	{ id: '0', label: 'Off' },
	{ id: '1', label: 'On' },
]

function numberedChoices(label, count, first = 1) {
	return Array.from({ length: count }, (_, index) => ({
		id: String(first + index),
		label: label + ' ' + (index + 1),
	}))
}

function dropdown(id, label, choices) {
	return { type: 'dropdown', id, label, choices, default: choices[0].id }
}

class MatrixInstance extends InstanceBase {
	getConfigFields() {
		return [
			{ ...dropdown('model', 'Matrix Model', models), width: 12 },
			{ type: 'textinput', id: 'host', label: 'IP Address', width: 6, default: '192.168.1.100', regex: Regex.IP },
			{ type: 'textinput', id: 'port', label: 'Port', width: 6, default: '23', regex: Regex.PORT },
		]
	}

	async init(config) {
		await this.configUpdated(config)
	}

	async configUpdated(config) {
		this.socket?.destroy()
		this.socket = undefined
		this.registerActions(String(config.model) === '8' ? 8 : 16)

		const port = Number(config.port ?? 23)
		if (!config.host || !Number.isInteger(port) || port < 1 || port > 65535) {
			this.updateStatus(InstanceStatus.BadConfig, 'Enter the matrix IP address and a valid TCP port')
			return
		}

		this.updateStatus(InstanceStatus.Connecting)
		const socket = new TCPHelper(config.host, port)
		this.socket = socket
		socket.on('status_change', (status, message) => this.updateStatus(status, message))
		socket.on('error', (error) => this.log('error', error.message))
		socket.on('connect', () => {
			socket.send('\r\n').catch((error) => this.log('error', error.message))
		})
	}

	async destroy() {
		this.socket?.destroy()
		this.socket = undefined
	}

	registerActions(portCount) {
		const inputs = numberedChoices('Input', portCount)
		const outputs = numberedChoices('Output', portCount)
		const presets = numberedChoices('Preset', 8)
		const edids = [...edidChoices, ...numberedChoices('Copy from HDMI output', portCount, 24)]

		const action = (name, options, command) => ({
			name,
			options,
			callback: async ({ options: values }) => {
				const invalidOption = options.find((field) => !field.choices.some((choice) => choice.id === String(values[field.id])))
				if (invalidOption) {
					this.log('warn', name + ': invalid ' + invalidOption.label + ' for this model')
					return
				}
				await this.sendCommand(command(values))
			},
		})

		this.setActionDefinitions({
			route: action('Route input to output', [
				dropdown('input', 'Input', inputs),
				dropdown('output', 'Output', outputs),
			], ({ input, output }) => 's in ' + input + ' av out ' + output + '!'),
			preset_recall: action('Recall Preset', [dropdown('preset', 'Preset', presets)],
				({ preset }) => 's recall preset ' + preset + '!'),
			preset_save: action('Save Preset', [dropdown('preset', 'Preset', presets)],
				({ preset }) => 's save preset ' + preset + '!'),
			set_edid: action('Change EDID', [
				dropdown('select_input', 'Select Input', [allInputs, ...inputs]),
				dropdown('select_edid', 'EDID', edids),
			], ({ select_input, select_edid }) => 's edid in ' + select_input + ' from ' + select_edid + '!'),
			power: action('Power', [{ ...dropdown('power_set', 'Power', powerChoices), default: '1' }],
				({ power_set }) => 's power ' + power_set + '!'),
		})
	}

	async sendCommand(command) {
		try {
			if (!(await this.socket?.send(command + '\r\n'))) {
				this.log('warn', 'Matrix is disconnected')
			}
		} catch (error) {
			this.log('error', error.message)
		}
	}
}

runEntrypoint(MatrixInstance, [])
