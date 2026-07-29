// Reads the stock filament list from the printer so it matches the installed firmware
const fs = require('fs')
const path = require('path')
const {PRINTERS} = require(path.join(__dirname, '..', 'user-config.js'))
const seedFile = path.join(__dirname, 'sourcedata', 'material_database.json')

// printer.cfg opens with a comment naming the model, e.g. "# F008", and the firmware
// keeps a read only database per model under /rom
const readFactoryDatabase = "M=$(head -1 /mnt/UDISK/printer_data/config/printer.cfg | tr -d '# \\r'); cat /rom/etc/sysConfig/defData/material/${M}_material_database.json"

const fetchFromPrinter = (printer) => {
    return new Promise((resolve, reject) => {
        // required here so the rest of the module still loads without the ssh2 install
        const {Client} = require('ssh2')
        const client = new Client()
        client.on('error', (err) => reject(err))
        client.on('ready', () => {
            client.exec(readFactoryDatabase, (err, stream) => {
                if (err) {
                    client.end()
                    return reject(err)
                }
                let output = ''
                stream.on('data', (data) => output += data.toString())
                stream.on('close', () => {
                    client.end()
                    resolve(output)
                })
            })
        })
        client.connect({
            host: printer.ip,
            port: 22,
            username: printer.user,
            password: printer.pass,
            readyTimeout: 5000
        })
    })
}

const mergeStock = (factory, seed) => {
    let factoryIds = factory.result.list.map(entry => entry.base.id)
    let extras = seed.result.list.filter(entry => !factoryIds.includes(entry.base.id))
    let list = factory.result.list.concat(extras)
    return Object.assign({}, factory, {
        result: Object.assign({}, factory.result, {list: list, count: list.length})
    })
}

const getStockDatabase = async (fetch = () => fetchFromPrinter(PRINTERS[0])) => {
    try {
        let factory = JSON.parse(await fetch())
        if (!factory.result || !Array.isArray(factory.result.list)) return null
        let seed = JSON.parse(fs.readFileSync(seedFile))
        let merged = mergeStock(factory, seed)
        let added = merged.result.list.length - factory.result.list.length
        console.log(`Stock filaments read from printer: ${factory.result.list.length} from firmware, ${added} added from the bundled list`)
        return merged
    } catch (err) {
        console.log(`Could not read stock filaments from the printer, using the bundled list (${err.message})`)
        return null
    }
}

module.exports = {getStockDatabase, mergeStock}
